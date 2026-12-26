import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { uploadKycImage, deletePrivateAsset } from '@/lib/cloudinary';
import { validateUpload, type ValidatedUpload } from '@/lib/uploadValidation';
import { createNotification } from '@/lib/notifications';
import { kycSubmitRateLimit, enforceLimit } from '@/lib/ratelimit';
import { requireActiveSession } from '@/lib/authz';

export async function POST(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isVerified: true, kycSubmission: { select: { status: true } } },
  });
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }
  if (user.isVerified || user.kycSubmission?.status === 'APPROVED') {
    return NextResponse.json({ error: 'Your identity is already verified.' }, { status: 409 });
  }
  if (user.kycSubmission?.status === 'PENDING') {
    return NextResponse.json(
      { error: 'Your identity verification is already under review.' },
      { status: 409 },
    );
  }

  const { allowed, message } = await enforceLimit(
    kycSubmitRateLimit,
    session.user.id,
    'You can only submit KYC documents 3 times per hour. Please wait before trying again.',
  );
  if (!allowed) {
    return NextResponse.json({ error: message }, { status: 429 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
  }

  const validated: ValidatedUpload[] = [];
  for (const [label, field] of [
    ['IC front', 'icFront'],
    ['IC back', 'icBack'],
    ['Selfie', 'selfie'],
  ] as const) {
    const result = await validateUpload(formData.get(field), { allowed: ['jpeg', 'png'] });
    if (!result.ok) {
      return NextResponse.json({ error: `${label}: ${result.error}` }, { status: 400 });
    }
    validated.push(result.file);
  }

  const uploadResults = await Promise.allSettled(
    validated.map((file) => uploadKycImage(file.buffer, file.mimeType)),
  );

  const uploadFailed = uploadResults.some((r) => r.status === 'rejected');
  if (uploadFailed) {
    await Promise.allSettled(
      uploadResults
        .filter((r): r is PromiseFulfilledResult<{ url: string; publicId: string }> => r.status === 'fulfilled')
        .map((r) => deletePrivateAsset(r.value)),
    );
    return NextResponse.json({ error: 'Failed to upload images. Please try again.' }, { status: 500 });
  }

  const [icFrontResult, icBackResult, selfieResult] = uploadResults.map(
    (r) => (r as PromiseFulfilledResult<{ url: string; publicId: string }>).value,
  );
  const newAssets = [icFrontResult, icBackResult, selfieResult];

  let txResult: {
    conflict: string | null;
    oldAssets: { url: string; publicId: string }[];
  };
  try {
    txResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${session.user.id} FOR UPDATE`;
      const freshUser = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { isVerified: true, kycSubmission: true },
      });
      if (!freshUser || freshUser.isVerified || freshUser.kycSubmission?.status === 'APPROVED') {
        return { conflict: 'Your identity is already verified.', oldAssets: [] };
      }
      if (freshUser.kycSubmission?.status === 'PENDING') {
        return { conflict: 'Your identity verification is already under review.', oldAssets: [] };
      }

      const oldAssets = freshUser.kycSubmission
        ? [
            { url: freshUser.kycSubmission.icFrontUrl, publicId: freshUser.kycSubmission.icFrontPublicId },
            { url: freshUser.kycSubmission.icBackUrl, publicId: freshUser.kycSubmission.icBackPublicId },
            { url: freshUser.kycSubmission.selfieUrl, publicId: freshUser.kycSubmission.selfiePublicId },
          ]
        : [];

      await tx.kycSubmission.upsert({
        where: { userId: session.user.id },
        create: {
          userId: session.user.id,
          icFrontUrl: icFrontResult.url,
          icFrontPublicId: icFrontResult.publicId,
          icBackUrl: icBackResult.url,
          icBackPublicId: icBackResult.publicId,
          selfieUrl: selfieResult.url,
          selfiePublicId: selfieResult.publicId,
          status: 'PENDING',
        },
        update: {
          icFrontUrl: icFrontResult.url,
          icFrontPublicId: icFrontResult.publicId,
          icBackUrl: icBackResult.url,
          icBackPublicId: icBackResult.publicId,
          selfieUrl: selfieResult.url,
          selfiePublicId: selfieResult.publicId,
          status: 'PENDING',
          rejectedReason: null,
          reviewedById: null,
          reviewedAt: null,
          submittedAt: new Date(),
        },
      });
      await tx.user.update({
        where: { id: session.user.id },
        data: { kycRejectedReason: null },
      });

      return { conflict: null, oldAssets };
    });
  } catch (err) {
    await Promise.allSettled(newAssets.map((asset) => deletePrivateAsset(asset)));
    throw err;
  }

  if (txResult.conflict) {
    await Promise.allSettled(newAssets.map((asset) => deletePrivateAsset(asset)));
    return NextResponse.json({ error: txResult.conflict }, { status: 409 });
  }

  if (txResult.oldAssets.length > 0) {
    const deletions = await Promise.allSettled(
      txResult.oldAssets.map((asset) => deletePrivateAsset(asset)),
    );
    deletions.forEach((r, i) => {
      if (r.status === 'rejected') console.error(`[kyc] old image cleanup failed [${i}]:`, r.reason);
    });
  }

  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', deletedAt: null, isSuspended: false },
    select: { id: true },
  });

  await Promise.allSettled(
    admins.map((admin) =>
      createNotification(
        admin.id,
        'KYC_SUBMITTED',
        'New KYC submission',
        `${session.user.name} has submitted identity verification documents for review.`,
        '/dashboard/admin/kyc',
      ),
    ),
  );

  return NextResponse.json({ status: 'PENDING' });
}
