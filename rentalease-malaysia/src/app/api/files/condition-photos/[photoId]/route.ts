import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canReadTenancyPrivateAsset, serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ photoId: string }> },
) {
  const { photoId } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
    const userId = session.user.id;
    const photo = await prisma.conditionPhoto.findUnique({
      where: { id: photoId },
      select: {
        imageUrl: true,
        publicId: true,
        uploadedById: true,
        report: {
          select: {
            status: true,
            createdById: true,
            tenancy: {
              select: {
                tenantId: true,
                authorizedSignatoryUserId: true,
                leasePartyType: true,
                room: { select: { property: { select: { landlordId: true } } } },
                corporateOccupants: {
                  where: { linkedUserId: userId, status: 'LINKED' },
                  select: { id: true },
                },
              },
            },
          },
        },
      },
    });
    if (!photo) return null;
    if (
      photo.report.status === 'DRAFT' &&
      session.user.role !== 'ADMIN' &&
      photo.report.createdById !== userId
    ) {
      return null;
    }
    return canReadTenancyPrivateAsset(photo.report.tenancy, session, [photo.uploadedById], true)
      ? { url: photo.imageUrl, publicId: photo.publicId }
      : null;
  });
}
