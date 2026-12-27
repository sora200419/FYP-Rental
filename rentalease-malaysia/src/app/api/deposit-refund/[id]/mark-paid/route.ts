// POST /api/deposit-refund/[id]/mark-paid
// Landlord uploads proof of deposit refund payment. Marks refund as PAID.
import { after, NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { deletePaymentProof, uploadRefundProof } from '@/lib/cloudinary';
import { validateUpload } from '@/lib/uploadValidation';
import { createNotification } from '@/lib/notifications';
import { sendDepositRefundPaidEmail } from '@/lib/email';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { isPdfAssetUrl, refundProofFileHref } from '@/lib/privateFiles';
import { computeDepositSettlementHash, sha256Buffer } from '@/lib/evidenceHash';
import { createAndBroadcastAnchor, defaultAnchorLabel } from '@/lib/blockchainAnchors';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const refund = await prisma.depositRefund.findFirst({
    where: {
      id,
      status: 'AGREED',
      tenancy: { room: { property: { landlordId: session.user.id } } },
    },
    select: {
      id: true,
      refundAmount: true,
      tenancyId: true,
      tenancy: { select: { tenantId: true } },
    },
  });

  if (!refund) {
    return NextResponse.json(
      { error: 'Refund not found or not in AGREED status' },
      { status: 404 },
    );
  }

  const isZeroRefund = Math.round(Number(refund.refundAmount) * 100) <= 0;

  let uploadedAsset: { url: string; publicId: string } | null = null;
  let uploadedProofSha256: string | null = null;
  if (!isZeroRefund) {
    const rate = await enforceLimit(
      uploadRateLimit,
      session.user.id,
      'Too many uploads. Please wait a while before uploading again.',
    );
    if (!rate.allowed) {
      return NextResponse.json({ error: rate.message }, { status: 429 });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
    }

    const validation = await validateUpload(formData.get('file'), {
      allowed: ['jpeg', 'png', 'webp', 'pdf'],
    });
    if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });
    const file = validation.file;
    uploadedProofSha256 = sha256Buffer(file.buffer);

    try {
      uploadedAsset = await uploadRefundProof(file.buffer, file.mimeType);
    } catch {
      return NextResponse.json({ error: 'File upload failed. Please try again.' }, { status: 500 });
    }
  }

  let updatedCount = 0;
  try {
    const res = await prisma.depositRefund.updateMany({
      where: { id, status: 'AGREED' },
      data: {
        status: 'PAID',
        paidProofUrl: uploadedAsset?.url ?? null,
        paidProofPublicId: uploadedAsset?.publicId ?? null,
        paidProofSha256: uploadedProofSha256,
        paidAt: new Date(),
      },
    });
    updatedCount = res.count;
  } catch (err) {
    if (uploadedAsset) {
      await deletePaymentProof(uploadedAsset).catch(() => null);
    }
    throw err;
  }

  if (updatedCount === 0) {
    if (uploadedAsset) {
      await deletePaymentProof(uploadedAsset).catch(() => null);
    }
    return NextResponse.json(
      { error: 'Refund is no longer in AGREED status.' },
      { status: 409 },
    );
  }

  const amountStr = Number(refund.refundAmount).toFixed(2);

  await createNotification(
    refund.tenancy.tenantId,
    'DEPOSIT_REFUND_PAID',
    isZeroRefund ? 'Deposit settlement completed' : 'Deposit refund paid',
    isZeroRefund
      ? 'Your landlord has finalized the deposit settlement with RM 0.00 remaining to refund.'
      : `Your landlord has transferred your deposit refund of RM ${amountStr}. Proof of payment has been uploaded.`,
    tenantTenancyHref(refund.tenancyId),
  );

  const tenantUser = await prisma.user.findUnique({
    where: { id: refund.tenancy.tenantId },
    select: { email: true, name: true },
  });
  after(async () => {
    const tasks: Promise<unknown>[] = [];
    if (tenantUser) {
      tasks.push(
        sendDepositRefundPaidEmail(
          tenantUser.email,
          tenantUser.name ?? 'Tenant',
          amountStr,
          refund.tenancyId,
        ),
      );
    }
    tasks.push(
      (async () => {
        const freshRefund = await prisma.depositRefund.findUnique({
          where: { id },
          select: {
            id: true,
            tenancyId: true,
            originalAmount: true,
            refundAmount: true,
            status: true,
            paidAt: true,
            paidProofSha256: true,
            deductions: {
              select: {
                id: true,
                reason: true,
                amount: true,
                status: true,
                tenantDisputeNote: true,
                photoIds: true,
              },
            },
          },
        });
        if (!freshRefund) return;
        const payloadHash = computeDepositSettlementHash(freshRefund);
        await createAndBroadcastAnchor({
          tenancyId: freshRefund.tenancyId,
          recordType: 'DEPOSIT_SETTLEMENT',
          entityId: freshRefund.id,
          label: defaultAnchorLabel('DEPOSIT_SETTLEMENT'),
          payloadHash,
        });
      })().catch((err: unknown) => {
        console.error('[Blockchain] Deposit settlement anchor failed:', err);
      }),
    );
    await Promise.allSettled(tasks);
  });

  return NextResponse.json({
    message: isZeroRefund
      ? 'Deposit settlement marked as complete'
      : 'Deposit refund marked as paid',
    paidProofUrl: uploadedAsset ? refundProofFileHref(id) : null,
    paidProofIsPdf: isPdfAssetUrl(uploadedAsset?.url),
  });
}
