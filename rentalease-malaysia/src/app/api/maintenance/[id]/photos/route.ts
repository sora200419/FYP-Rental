// POST /api/maintenance/[id]/photos
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { validateUpload } from '@/lib/uploadValidation';
import { deletePrivateAsset, uploadMaintenancePhoto } from '@/lib/cloudinary';
import { maintenancePhotoFileHref } from '@/lib/privateFiles';

const MAX_PHOTOS_PER_TICKET = 10;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: ticketId } = await params;
  const userId = session.user.id;

  const ticket = await prisma.maintenanceTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      status: true,
      _count: { select: { photos: true } },
      tenancy: {
        select: {
          tenantId: true,
          authorizedSignatoryUserId: true,
          room: { select: { property: { select: { landlordId: true } } } },
        },
      },
    },
  });

  if (!ticket) {
    return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  }

  const isLandlord = ticket.tenancy.room.property.landlordId === userId;
  const isTenant =
    ticket.tenancy.tenantId === userId ||
    ticket.tenancy.authorizedSignatoryUserId === userId;

  if (!isLandlord && !isTenant) {
    return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  }

  if (ticket.status === 'CLOSED' || ticket.status === 'REJECTED') {
    return NextResponse.json(
      { error: 'Cannot upload photos to a closed or rejected ticket.' },
      { status: 409 },
    );
  }

  if (ticket._count.photos >= MAX_PHOTOS_PER_TICKET) {
    return NextResponse.json(
      { error: `Maximum of ${MAX_PHOTOS_PER_TICKET} photos per ticket.` },
      { status: 422 },
    );
  }

  const rate = await enforceLimit(
    uploadRateLimit,
    userId,
    'Too many uploads. Please wait before uploading another photo.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  let uploadedAsset: { url: string; publicId: string } | null = null;
  try {
    const formData = await request.formData();
    const validation = await validateUpload(formData.get('file'), {
      allowed: ['jpeg', 'png', 'webp', 'heic'],
    });
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const captionRaw = String(formData.get('caption') ?? '').trim();
    const caption = captionRaw ? captionRaw.slice(0, 300) : null;
    const isResolution = isLandlord && String(formData.get('isResolution') ?? '') === 'true';

    const uploaded = await uploadMaintenancePhoto(
      validation.file.buffer,
      validation.file.mimeType,
    );
    uploadedAsset = uploaded;

    const photo = await prisma.maintenancePhoto.create({
      data: {
        ticketId: ticket.id,
        uploadedById: userId,
        imageUrl: uploaded.url,
        publicId: uploaded.publicId,
        caption,
        isResolution,
      },
      select: {
        id: true,
        caption: true,
        isResolution: true,
        uploadedById: true,
        createdAt: true,
      },
    });

    uploadedAsset = null;
    return NextResponse.json(
      {
        photo: {
          ...photo,
          imageUrl: maintenancePhotoFileHref(photo.id),
          createdAt: photo.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (uploadedAsset) {
      await deletePrivateAsset(uploadedAsset).catch(() => {});
    }
    console.error('[maintenance/photos] upload failed:', error);
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
