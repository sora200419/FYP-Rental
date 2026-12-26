// src/app/api/payments/[id]/proof/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { uploadProofDocument, deletePaymentProof } from '@/lib/cloudinary';
import { validateUpload } from '@/lib/uploadValidation';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { requireActiveSession } from '@/lib/authz';
import { isPdfAssetUrl, paymentProofFileHref } from '@/lib/privateFiles';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: paymentId } = await params;

  // Verify the payment belongs to this tenant's tenancy
  const payment = await prisma.rentPayment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      status: true,
      tenancy: {
        select: {
          tenantId: true,
          room: {
            select: {
              property: {
                select: { landlordId: true, address: true },
              },
            },
          },
          tenant: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!payment || payment.tenancy.tenantId !== session.user.id) {
    return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
  }

  if (payment.status === 'PAID' || payment.status === 'WAIVED') {
    return NextResponse.json(
      { error: 'This payment is already settled' },
      { status: 409 },
    );
  }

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
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const file = validation.file;

  // Upload the new file first without removing the previous asset until DB commits.
  const uploadResult = await uploadProofDocument(
    file.buffer,
    file.mimeType,
    'rentalease/payment-proofs',
  );

  let txResult: {
    conflict: boolean;
    oldProofs: { imageUrl: string; publicId: string }[];
    createdProofId: string | null;
  };
  try {
    txResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "RentPayment" WHERE id = ${paymentId} FOR UPDATE`;
      const fresh = await tx.rentPayment.findUnique({
        where: { id: paymentId },
        select: {
          status: true,
          proofs: { select: { imageUrl: true, publicId: true } },
        },
      });
      if (!fresh || fresh.status === 'PAID' || fresh.status === 'WAIVED') {
        return { conflict: true, oldProofs: [], createdProofId: null };
      }

      const oldProofs = fresh.proofs;
      await tx.paymentProof.deleteMany({ where: { paymentId } });
      const created = await tx.paymentProof.create({
        data: {
          paymentId,
          imageUrl: uploadResult.url,
          publicId: uploadResult.publicId,
          uploadedById: session.user.id,
        },
        select: { id: true },
      });
      await tx.rentPayment.update({
        where: { id: paymentId },
        data: {
          status: 'UNDER_REVIEW',
          rejectionReason: null, // clear any previous rejection
        },
      });

      return { conflict: false, oldProofs, createdProofId: created.id };
    });
  } catch (err) {
    await deletePaymentProof({
      url: uploadResult.url,
      publicId: uploadResult.publicId,
    }).catch(() => null);
    throw err;
  }

  if (txResult.conflict || !txResult.createdProofId) {
    await deletePaymentProof({
      url: uploadResult.url,
      publicId: uploadResult.publicId,
    }).catch(() => null);
    return NextResponse.json(
      { error: 'This payment is already settled' },
      { status: 409 },
    );
  }

  if (txResult.oldProofs.length > 0) {
    await Promise.allSettled(
      txResult.oldProofs.map((proof) =>
        deletePaymentProof({
          url: proof.imageUrl,
          publicId: proof.publicId,
        }).catch(() => null),
      ),
    );
  }

  await createNotification(
    payment.tenancy.room.property.landlordId,
    'PAYMENT_PROOF_UPLOADED',
    'Payment proof uploaded',
    `${payment.tenancy.tenant.name} uploaded a payment proof for ${payment.tenancy.room.property.address}. Please verify it.`,
    `/dashboard/landlord/payments`,
  );

  return NextResponse.json({
    ok: true,
    proofId: txResult.createdProofId,
    imageUrl: paymentProofFileHref(txResult.createdProofId),
    isPdf: isPdfAssetUrl(uploadResult.url),
  });
}
