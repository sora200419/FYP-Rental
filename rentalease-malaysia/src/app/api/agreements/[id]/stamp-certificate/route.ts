// POST   /api/agreements/[id]/stamp-certificate — Upload/replace LHDN e-Duti Setem certificate (private + anchored)
// DELETE /api/agreements/[id]/stamp-certificate — Remove uploaded LHDN stamp certificate
import { after, NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { deletePrivateAsset, uploadStampCertificate } from '@/lib/cloudinary';
import { validateUpload } from '@/lib/uploadValidation';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { sha256Buffer } from '@/lib/evidenceHash';
import { createAndBroadcastAnchor, defaultAnchorLabel } from '@/lib/blockchainAnchors';
import { createNotification } from '@/lib/notifications';
import { isPdfAssetUrl, stampCertificateFileHref } from '@/lib/privateFiles';
import { tenantTenancyHref } from '@/lib/tenantLinks';

const MAX_REF_LENGTH = 80;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    uploadRateLimit,
    session.user.id,
    'Too many uploads. Please wait a while before uploading again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  const { id } = await params;
  const agreement = await prisma.agreement.findFirst({
    where: {
      id,
      tenancy: {
        OR: [
          { room: { property: { landlordId: session.user.id } } },
          { tenantId: session.user.id },
          { authorizedSignatoryUserId: session.user.id },
        ],
      },
    },
    select: {
      id: true,
      tenancyId: true,
      status: true,
      signedAt: true,
      stampCertificateUrl: true,
      stampCertificatePublicId: true,
      tenancy: {
        select: {
          tenantId: true,
          room: {
            select: {
              property: { select: { landlordId: true, address: true } },
            },
          },
        },
      },
    },
  });

  if (!agreement) {
    return NextResponse.json({ error: 'Agreement not found' }, { status: 404 });
  }

  if (
    !['PENDING_SIGNATURE_PROOF', 'SIGNED'].includes(agreement.status) ||
    !agreement.signedAt
  ) {
    return NextResponse.json(
      { error: 'An LHDN stamp certificate can only be uploaded after the agreement is signed.' },
      { status: 409 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
  }

  const validation = await validateUpload(formData.get('file'), {
    allowed: ['pdf', 'jpeg', 'png', 'webp'],
  });
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const file = validation.file;

  const referenceRaw = formData.get('reference');
  let stampCertificateReference: string | null = null;
  if (typeof referenceRaw === 'string' && referenceRaw.trim()) {
    stampCertificateReference = referenceRaw.trim().slice(0, MAX_REF_LENGTH);
  }

  const dutyPaidRaw = formData.get('dutyPaidAmount');
  let stampDutyPaidAmount: number | null = null;
  if (typeof dutyPaidRaw === 'string' && dutyPaidRaw.trim()) {
    const parsedDuty = Number(dutyPaidRaw.trim());
    if (!Number.isFinite(parsedDuty) || parsedDuty < 0 || parsedDuty > 1_000_000) {
      return NextResponse.json(
        { error: 'Stamp duty amount must be a valid number between 0 and 1,000,000.' },
        { status: 400 },
      );
    }
    stampDutyPaidAmount = Math.round(parsedDuty * 100) / 100;
  }

  const stampedAtRaw = formData.get('stampedAt');
  let stampedAt = new Date();
  if (typeof stampedAtRaw === 'string' && stampedAtRaw.trim()) {
    const candidate = new Date(stampedAtRaw.trim());
    if (!Number.isNaN(candidate.getTime())) {
      stampedAt = candidate;
    }
  }

  const fileSha256 = sha256Buffer(file.buffer);
  let uploaded: { url: string; publicId: string };
  try {
    uploaded = await uploadStampCertificate(file.buffer, file.mimeType);
  } catch {
    return NextResponse.json(
      { error: 'File upload failed. Please try again.' },
      { status: 500 },
    );
  }

  const previousAsset =
    agreement.stampCertificateUrl && agreement.stampCertificatePublicId
      ? {
          url: agreement.stampCertificateUrl,
          publicId: agreement.stampCertificatePublicId,
        }
      : null;

  try {
    await prisma.agreement.update({
      where: { id: agreement.id },
      data: {
        stampCertificateUrl: uploaded.url,
        stampCertificatePublicId: uploaded.publicId,
        stampCertificateSha256: fileSha256,
        stampCertificateReference,
        stampDutyPaidAmount,
        stampedAt,
        stampUploadedById: session.user.id,
      },
    });
  } catch (err) {
    await deletePrivateAsset(uploaded).catch(() => null);
    throw err;
  }

  if (previousAsset) {
    await deletePrivateAsset(previousAsset).catch(() => null);
  }

  const landlordId = agreement.tenancy.room.property.landlordId;
  const recipientId =
    session.user.id === landlordId ? agreement.tenancy.tenantId : landlordId;
  const linkPath =
    recipientId === landlordId
      ? `/dashboard/landlord/tenancies/${agreement.tenancyId}`
      : tenantTenancyHref(agreement.tenancyId);

  await createNotification(
    recipientId,
    'STAMP_DUTY_DEADLINE',
    'LHDN stamp certificate uploaded',
    `The stamped e-Duti Setem certificate for ${agreement.tenancy.room.property.address} has been uploaded and recorded.`,
    linkPath,
  );

  after(async () => {
    try {
      await createAndBroadcastAnchor({
        tenancyId: agreement.tenancyId,
        recordType: 'STAMP_CERTIFICATE',
        entityId: agreement.id,
        label: defaultAnchorLabel('STAMP_CERTIFICATE'),
        payloadHash: fileSha256,
      });
    } catch (err) {
      console.error('[Blockchain] Stamp certificate anchor failed:', err);
    }
  });

  return NextResponse.json(
    {
      ok: true,
      certificateUrl: stampCertificateFileHref(agreement.id),
      isPdf: isPdfAssetUrl(uploaded.url),
      fileSha256,
      reference: stampCertificateReference,
      dutyPaidAmount: stampDutyPaidAmount,
      stampedAt: stampedAt.toISOString(),
    },
    { status: 201 },
  );
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const agreement = await prisma.agreement.findFirst({
    where: {
      id,
      tenancy: {
        OR: [
          { room: { property: { landlordId: session.user.id } } },
          { tenantId: session.user.id },
          { authorizedSignatoryUserId: session.user.id },
        ],
      },
    },
    select: {
      id: true,
      stampCertificateUrl: true,
      stampCertificatePublicId: true,
      stampUploadedById: true,
      tenancy: {
        select: {
          room: { select: { property: { select: { landlordId: true } } } },
        },
      },
    },
  });

  if (!agreement || !agreement.stampCertificateUrl || !agreement.stampCertificatePublicId) {
    return NextResponse.json({ error: 'Stamp certificate not found' }, { status: 404 });
  }

  const isLandlord = agreement.tenancy.room.property.landlordId === session.user.id;
  const isUploader = agreement.stampUploadedById === session.user.id;
  if (!isLandlord && !isUploader) {
    return NextResponse.json({ error: 'Stamp certificate not found' }, { status: 404 });
  }

  const oldAsset = {
    url: agreement.stampCertificateUrl,
    publicId: agreement.stampCertificatePublicId,
  };

  await prisma.agreement.update({
    where: { id: agreement.id },
    data: {
      stampCertificateUrl: null,
      stampCertificatePublicId: null,
      stampCertificateSha256: null,
      stampCertificateReference: null,
      stampDutyPaidAmount: null,
      stampedAt: null,
      stampUploadedById: null,
    },
  });

  await deletePrivateAsset(oldAsset).catch(() => null);

  return NextResponse.json({ ok: true });
}
