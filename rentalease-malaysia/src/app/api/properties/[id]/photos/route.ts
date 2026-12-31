import { NextResponse, NextRequest } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { prisma } from '@/lib/prisma';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { validateUpload } from '@/lib/uploadValidation';
import { uploadPropertyPhoto, deletePropertyPhoto } from '@/lib/cloudinary';
import { getIp } from '@/lib/audit';

const MAX_PROPERTY_PHOTOS = 30;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const property = await prisma.property.findFirst({
    where: { id, landlordId: auth.session.user.id },
    include: {
      photos: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
    },
  });

  if (!property) {
    return NextResponse.json({ error: 'Property not found' }, { status: 404 });
  }

  return NextResponse.json({ photos: property.photos });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const property = await prisma.property.findFirst({
    where: { id, landlordId: session.user.id },
    select: { id: true, _count: { select: { photos: true } } },
  });

  if (!property) {
    return NextResponse.json({ error: 'Property not found' }, { status: 404 });
  }
  if (property._count.photos >= MAX_PROPERTY_PHOTOS) {
    return NextResponse.json(
      { error: `Maximum of ${MAX_PROPERTY_PHOTOS} photos per property.` },
      { status: 422 },
    );
  }

  const rate = await enforceLimit(
    uploadRateLimit,
    session.user.id,
    'Too many uploads. Please wait a while before uploading again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
  }

  const caption = formData.get('caption');
  const validation = await validateUpload(formData.get('file'), {
    allowed: ['jpeg', 'png', 'webp'],
  });
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const file = validation.file;

  let url: string;
  let publicId: string;
  try {
    ({ url, publicId } = await uploadPropertyPhoto(file.buffer, file.mimeType));
  } catch {
    return NextResponse.json(
      { error: 'Upload failed. Please try again.' },
      { status: 500 },
    );
  }

  try {
    const photo = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Property" WHERE id = ${id} FOR UPDATE`;
      const currentCount = await tx.propertyPhoto.count({ where: { propertyId: id } });
      if (currentCount >= MAX_PROPERTY_PHOTOS) return null;
      return tx.propertyPhoto.create({
        data: {
          imageUrl: url,
          publicId,
          caption: typeof caption === 'string' && caption.trim() ? caption.trim() : null,
          propertyId: id,
          uploadedById: session.user.id,
        },
      });
    });

    if (!photo) {
      await deletePropertyPhoto(publicId).catch(() => {});
      return NextResponse.json(
        { error: `Maximum of ${MAX_PROPERTY_PHOTOS} photos per property.` },
        { status: 422 },
      );
    }

    return NextResponse.json({ photo }, { status: 201 });
  } catch (err) {
    await deletePropertyPhoto(publicId).catch(() => {});
    console.error('Property photo DB create failed:', err);
    return NextResponse.json({ error: 'Upload failed. Please try again.' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const photoId = searchParams.get('photoId');

  if (!photoId) {
    return NextResponse.json({ error: 'photoId is required' }, { status: 400 });
  }

  const deleted = await prisma.$transaction(async (tx) => {
    const photo = await tx.propertyPhoto.findFirst({
      where: {
        id: photoId,
        propertyId: id,
        property: { landlordId: session.user.id },
      },
    });
    if (!photo) return null;

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: 'PROPERTY_PHOTO_DELETED',
        entityName: 'PropertyPhoto',
        entityId: photoId,
        previousData: JSON.parse(JSON.stringify(photo)),
        ipAddress: getIp(request),
      },
    });
    await tx.propertyPhoto.delete({ where: { id: photoId } });
    return photo;
  });

  if (!deleted) {
    return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  }

  await deletePropertyPhoto(deleted.publicId).catch((err) => {
    console.error('Cloudinary delete failed for', deleted.publicId, err);
  });

  return NextResponse.json({ ok: true });
}
