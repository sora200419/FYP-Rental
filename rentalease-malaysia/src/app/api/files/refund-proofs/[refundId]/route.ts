import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canReadTenancyPrivateAsset, serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ refundId: string }> },
) {
  const { refundId } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
    const refund = await prisma.depositRefund.findUnique({
      where: { id: refundId },
      select: {
        paidProofUrl: true,
        paidProofPublicId: true,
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
      !refund ||
      !refund.paidProofUrl ||
      !refund.paidProofPublicId ||
      !canReadTenancyPrivateAsset(refund.tenancy, session, [], true)
    ) {
      return null;
    }
    return { url: refund.paidProofUrl, publicId: refund.paidProofPublicId };
  });
}
