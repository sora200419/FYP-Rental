import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canReadTenancyPrivateAsset, serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ agreementId: string }> },
) {
  const { agreementId } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: {
        stampCertificateUrl: true,
        stampCertificatePublicId: true,
        tenancy: {
          select: {
            tenantId: true,
            authorizedSignatoryUserId: true,
            leasePartyType: true,
            room: { select: { property: { select: { landlordId: true } } } },
            corporateOccupants: {
              where: { linkedUserId: session.user.id, status: 'LINKED' },
              select: { id: true },
            },
          },
        },
      },
    });
    if (
      !agreement ||
      !agreement.stampCertificateUrl ||
      !agreement.stampCertificatePublicId ||
      !canReadTenancyPrivateAsset(agreement.tenancy, session, [], true)
    ) {
      return null;
    }
    return {
      url: agreement.stampCertificateUrl,
      publicId: agreement.stampCertificatePublicId,
    };
  });
}
