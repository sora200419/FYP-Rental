import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { uploadProofDocument, deletePaymentProof } from '@/lib/cloudinary';
import { validateUpload } from '@/lib/uploadValidation';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { requireActiveSession } from '@/lib/authz';
import { isZeroDeposit } from '@/lib/tenancyLifecycle';
import { depositProofFileHref, isPdfAssetUrl } from '@/lib/privateFiles';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: tenancyId } = await params;

  const tenancy = await prisma.tenancy.findUnique({
    where: { id: tenancyId },
    select: {
      id: true,
      tenantId: true,
      status: true,
      depositAmount: true,
      depositStatus: true,
      room: {
        select: {
          property: { select: { landlordId: true, address: true } },
        },
      },
      tenant: { select: { id: true, name: true } },
    },
  });

  if (!tenancy || tenancy.tenantId !== session.user.id) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  if (isZeroDeposit(tenancy.depositAmount)) {
    return NextResponse.json(
      { error: 'No security deposit is required for this tenancy.' },
      { status: 400 },
    );
  }

  if (tenancy.depositStatus === 'PAID') {
    return NextResponse.json(
      { error: 'Deposit is already confirmed as paid' },
      { status: 409 },
    );
  }

  if (tenancy.status !== 'PENDING' && tenancy.status !== 'ACTIVE') {
    return NextResponse.json(
      { error: 'Deposit proof can only be uploaded for an accepted, ongoing tenancy.' },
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

  const uploadResult = await uploadProofDocument(
    file.buffer,
    file.mimeType,
    'rentalease/deposit-proofs',
  );

  let txResult: {
    conflict: string | null;
    conflictStatus?: number;
    createdProofId?: string;
    oldAssets: { url: string; publicId: string }[];
  };
  try {
    txResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenancy" WHERE id = ${tenancyId} FOR UPDATE`;
      const fresh = await tx.tenancy.findUnique({
        where: { id: tenancyId },
        select: {
          status: true,
          depositAmount: true,
          depositStatus: true,
          depositProofs: { select: { imageUrl: true, publicId: true } },
        },
      });
      if (!fresh) {
        return { conflict: 'Tenancy not found', conflictStatus: 404, oldAssets: [] };
      }
      if (isZeroDeposit(fresh.depositAmount)) {
        return {
          conflict: 'No security deposit is required for this tenancy.',
          conflictStatus: 400,
          oldAssets: [],
        };
      }
      if (fresh.depositStatus === 'PAID') {
        return { conflict: 'Deposit is already confirmed as paid', conflictStatus: 409, oldAssets: [] };
      }
      if (fresh.status !== 'PENDING' && fresh.status !== 'ACTIVE') {
        return {
          conflict: 'Deposit proof can only be uploaded for an accepted, ongoing tenancy.',
          conflictStatus: 409,
          oldAssets: [],
        };
      }

      const oldAssets = fresh.depositProofs.map((p) => ({
        url: p.imageUrl,
        publicId: p.publicId,
      }));
      await tx.depositProof.deleteMany({ where: { tenancyId } });
      const created = await tx.depositProof.create({
        data: {
          tenancyId,
          imageUrl: uploadResult.url,
          publicId: uploadResult.publicId,
          uploadedById: session.user.id,
        },
        select: { id: true },
      });
      await tx.tenancy.update({
        where: { id: tenancyId },
        data: {
          depositStatus: 'UNDER_REVIEW',
          depositRejectionReason: null,
        },
      });

      return { conflict: null, createdProofId: created.id, oldAssets };
    });
  } catch (err) {
    await deletePaymentProof(uploadResult).catch(() => null);
    throw err;
  }

  if (txResult.conflict || !txResult.createdProofId) {
    await deletePaymentProof(uploadResult).catch(() => null);
    return NextResponse.json(
      { error: txResult.conflict ?? 'Upload failed' },
      { status: txResult.conflictStatus ?? 409 },
    );
  }

  if (txResult.oldAssets.length > 0) {
    await Promise.allSettled(
      txResult.oldAssets.map((asset) => deletePaymentProof(asset).catch(() => null)),
    );
  }

  await createNotification(
    tenancy.room.property.landlordId,
    'DEPOSIT_PROOF_UPLOADED',
    'Deposit proof uploaded',
    `${tenancy.tenant.name} uploaded a deposit payment proof for ${tenancy.room.property.address}. Please verify it.`,
    `/dashboard/landlord/tenancies/${tenancyId}`,
  );

  return NextResponse.json({
    ok: true,
    proofId: txResult.createdProofId,
    imageUrl: depositProofFileHref(txResult.createdProofId),
    isPdf: isPdfAssetUrl(uploadResult.url),
  });
}
