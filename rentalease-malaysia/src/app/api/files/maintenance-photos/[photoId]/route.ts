// GET /api/files/maintenance-photos/[photoId]
// Streams a private maintenance ticket photo through this origin.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { requireActiveSession } from '@/lib/authz';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ photoId: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { photoId } = await params;
  const photo = await prisma.maintenancePhoto.findUnique({
    where: { id: photoId },
    select: {
      imageUrl: true,
      publicId: true,
      uploadedById: true,
      ticket: {
        select: {
          tenancy: {
            select: {
              tenantId: true,
              authorizedSignatoryUserId: true,
              room: { select: { property: { select: { landlordId: true } } } },
            },
          },
        },
      },
    },
  });

  const userId = session.user.id;
  const tenancy = photo?.ticket.tenancy;
  const allowed =
    photo &&
    tenancy &&
    (session.user.role === 'ADMIN' ||
      photo.uploadedById === userId ||
      tenancy.tenantId === userId ||
      tenancy.authorizedSignatoryUserId === userId ||
      tenancy.room.property.landlordId === userId);

  if (!allowed) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return proxyPrivateAsset(
    getAssetAccessUrl({
      url: photo.imageUrl,
      publicId: photo.publicId,
    }),
  );
}
