import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { KYC_IMAGE_PARTS, type KycImagePart } from '@/lib/privateFiles';
import { serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ submissionId: string; part: string }> },
) {
  const { submissionId, part } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
    if (!KYC_IMAGE_PARTS.includes(part as KycImagePart)) return null;
    const submission = await prisma.kycSubmission.findUnique({
      where: { id: submissionId },
      select: {
        userId: true,
        icFrontUrl: true,
        icFrontPublicId: true,
        icBackUrl: true,
        icBackPublicId: true,
        selfieUrl: true,
        selfiePublicId: true,
      },
    });
    if (!submission || (session.user.role !== 'ADMIN' && submission.userId !== session.user.id)) {
      return null;
    }
    if (part === 'front') return { url: submission.icFrontUrl, publicId: submission.icFrontPublicId };
    if (part === 'back') return { url: submission.icBackUrl, publicId: submission.icBackPublicId };
    return { url: submission.selfieUrl, publicId: submission.selfiePublicId };
  });
}
