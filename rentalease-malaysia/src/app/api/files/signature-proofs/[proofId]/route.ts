import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canReadTenancyPrivateAsset, serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

const FORMAT_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
  'image/heif': 'heic',
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ proofId: string }> },
) {
  const { proofId } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
    const proof = await prisma.agreementSignatureProof.findUnique({
      where: { id: proofId },
      select: {
        fileUrl: true,
        publicId: true,
        mimeType: true,
        uploadedById: true,
        agreement: {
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
    if (
      !proof ||
      !canReadTenancyPrivateAsset(proof.agreement.tenancy, session, [proof.uploadedById])
    ) {
      return null;
    }
    return {
      url: proof.fileUrl,
      publicId: proof.publicId,
      format: FORMAT_BY_MIME[proof.mimeType] ?? null,
    };
  });
}
