import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canReadTenancyPrivateAsset, serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ proofId: string }> },
) {
  const { proofId } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
    const proof = await prisma.paymentProof.findUnique({
      where: { id: proofId },
      select: {
        imageUrl: true,
        publicId: true,
        uploadedById: true,
        payment: {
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
    if (!proof || !canReadTenancyPrivateAsset(proof.payment.tenancy, session, [proof.uploadedById])) {
      return null;
    }
    return { url: proof.imageUrl, publicId: proof.publicId };
  });
}
