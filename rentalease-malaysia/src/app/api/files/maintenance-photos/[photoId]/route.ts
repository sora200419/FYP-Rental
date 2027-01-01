import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canReadTenancyPrivateAsset, serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ photoId: string }> },
) {
  const { photoId } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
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
    if (!photo || !canReadTenancyPrivateAsset(photo.ticket.tenancy, session, [photo.uploadedById])) {
      return null;
    }
    return { url: photo.imageUrl, publicId: photo.publicId };
  });
}
