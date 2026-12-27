import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { buildAgreementEvent } from '@/lib/agreements/history';
import { buildRentScheduleEntries } from '@/lib/payments';
import { sendAgreementApprovedToTenantEmail, sendAgreementSignedEmail } from '@/lib/email';
import { getTenancyStatusAfterAgreementSignatureApproval } from '@/lib/tenancyLifecycle';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';
import { createAndBroadcastAnchor, defaultAnchorLabel } from '@/lib/blockchainAnchors';
import { computeSignatureProofHash } from '@/lib/evidenceHash';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; proofId: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id, proofId } = await params;
  let body: { action: 'APPROVE' | 'REJECT'; rejectionReason?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { action, rejectionReason } = body;

  if (action !== 'APPROVE' && action !== 'REJECT') {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  }

  const agreement = await prisma.agreement.findUnique({
    where: { id },
    include: {
      tenancy: {
        include: {
          tenant: { select: { id: true, name: true, email: true } },
          room: {
            include: {
              property: { select: { landlordId: true, address: true } },
            },
          },
          agreementPreferences: { select: { rentDueDay: true } },
        },
      },
      signatureProofs: {
        where: { id: proofId },
        take: 1,
      },
    },
  });

  if (
    !agreement ||
    agreement.tenancy.room.property.landlordId !== session.user.id
  ) {
    return NextResponse.json({ error: 'Agreement not found' }, { status: 404 });
  }

  const proof = agreement.signatureProofs[0] ?? null;
  if (!proof) {
    return NextResponse.json({ error: 'Signature proof not found' }, { status: 404 });
  }

  if (action === 'APPROVE' && proof.status === 'APPROVED') {
    return NextResponse.json({ ok: true, status: 'SIGNED' });
  }

  if (proof.status !== 'UNDER_REVIEW') {
    return NextResponse.json(
      { error: 'This signature proof is no longer under review.' },
      { status: 409 },
    );
  }

  if (agreement.status !== 'PENDING_SIGNATURE_PROOF') {
    return NextResponse.json(
      { error: 'This agreement is not awaiting signature proof review.' },
      { status: 409 },
    );
  }

  if (action === 'REJECT') {
    const trimmedReason = rejectionReason?.trim() ?? '';
    if (trimmedReason.length < 10) {
      return NextResponse.json(
        { error: 'Rejection reason must be at least 10 characters.' },
        { status: 400 },
      );
    }

    const rejected = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Agreement" WHERE id = ${id} FOR UPDATE`;
      const freshAgreement = await tx.agreement.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!freshAgreement || freshAgreement.status !== 'PENDING_SIGNATURE_PROOF') {
        return false;
      }

      const updated = await tx.agreementSignatureProof.updateMany({
        where: { id: proofId, agreementId: id, status: 'UNDER_REVIEW' },
        data: {
          status: 'REJECTED',
          rejectionReason: trimmedReason,
          reviewedById: session.user.id,
          reviewedAt: new Date(),
        },
      });
      if (updated.count === 0) return false;

      await tx.agreementEvent.create({
        data: buildAgreementEvent({
          agreementId: id,
          type: 'SIGNATURE_PROOF_REJECTED',
          actorRole: 'LANDLORD',
          actorUserId: session.user.id,
          summary: 'Landlord rejected the signed hard-copy proof and requested a re-upload.',
        }),
      });
      return true;
    });

    if (!rejected) {
      return NextResponse.json(
        { error: 'This signature proof is no longer under review.' },
        { status: 409 },
      );
    }

    await createNotification(
      agreement.tenancy.tenantId,
      'AGREEMENT_SIGNATURE_PROOF_REJECTED',
      'Signed agreement copy rejected',
      `Your uploaded signed copy for ${agreement.tenancy.room.property.address} was rejected. Reason: ${trimmedReason}`,
      tenantTenancyHref(agreement.tenancyId),
    );

    return NextResponse.json({ ok: true, status: 'PENDING_SIGNATURE_PROOF' });
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Tenancy" WHERE id = ${agreement.tenancyId} FOR UPDATE`;

    const [freshProof, freshAgreement, freshTenancy] = await Promise.all([
      tx.agreementSignatureProof.findUnique({
        where: { id: proofId },
        select: { status: true, agreementId: true },
      }),
      tx.agreement.findUnique({
        where: { id },
        select: { status: true },
      }),
      tx.tenancy.findUnique({
        where: { id: agreement.tenancyId },
        select: {
          status: true,
          depositStatus: true,
          depositAmount: true,
          startDate: true,
          endDate: true,
          monthlyRent: true,
          agreementPreferences: { select: { rentDueDay: true } },
        },
      }),
    ]);

    if (freshProof?.agreementId !== id) {
      return { outcome: 'conflict' as const, tenancyWillBeActive: false };
    }
    if (freshProof.status === 'APPROVED') {
      return { outcome: 'already_approved' as const, tenancyWillBeActive: false };
    }
    if (
      freshProof.status !== 'UNDER_REVIEW' ||
      freshAgreement?.status !== 'PENDING_SIGNATURE_PROOF' ||
      !freshTenancy
    ) {
      return { outcome: 'conflict' as const, tenancyWillBeActive: false };
    }

    const nextTenancyStatus = getTenancyStatusAfterAgreementSignatureApproval({
      currentTenancyStatus: freshTenancy.status,
      depositStatus: freshTenancy.depositStatus,
      depositAmount: freshTenancy.depositAmount,
    });
    const tenancyWillBeActive = nextTenancyStatus === 'ACTIVE';

    await tx.agreementSignatureProof.update({
      where: { id: proofId },
      data: {
        status: 'APPROVED',
        rejectionReason: null,
        reviewedById: session.user.id,
        reviewedAt: new Date(),
      },
    });

    await tx.agreement.update({
      where: { id },
      data: { status: 'SIGNED' },
    });

    await tx.tenancy.update({
      where: { id: agreement.tenancyId },
      data: { status: nextTenancyStatus },
    });

    if (tenancyWillBeActive) {
      const scheduledPayments = buildRentScheduleEntries(
        agreement.tenancyId,
        new Date(freshTenancy.startDate),
        new Date(freshTenancy.endDate),
        freshTenancy.monthlyRent,
        freshTenancy.agreementPreferences?.rentDueDay ?? null,
      );
      if (scheduledPayments.length > 0) {
        await tx.rentPayment.createMany({
          data: scheduledPayments,
          skipDuplicates: true,
        });
      }
    }

    await tx.agreementEvent.create({
      data: buildAgreementEvent({
        agreementId: id,
        type: 'SIGNATURE_PROOF_APPROVED',
        actorRole: 'LANDLORD',
        actorUserId: session.user.id,
        summary: tenancyWillBeActive
          ? 'Landlord approved the signed hard-copy proof. The tenancy is now active.'
          : 'Landlord approved the signed hard-copy proof. Awaiting security deposit confirmation.',
      }),
    });

    return { outcome: 'approved' as const, tenancyWillBeActive };
  });

  if (result.outcome === 'already_approved') {
    return NextResponse.json({ ok: true, status: 'SIGNED' });
  }
  if (result.outcome === 'conflict') {
    return NextResponse.json(
      { error: 'This signature proof is no longer under review.' },
      { status: 409 },
    );
  }

  const { tenancyWillBeActive } = result;
  const tenantEmail = agreement.tenancy.tenant.email;
  const tenantName = agreement.tenancy.tenant.name;
  const landlordEmail = session.user.email;
  const landlordName = session.user.name ?? 'Landlord';
  const address = agreement.tenancy.room.property.address;
  const tenancyId = agreement.tenancyId;

  await createNotification(
    agreement.tenancy.tenantId,
    'AGREEMENT_SIGNATURE_PROOF_APPROVED',
    tenancyWillBeActive
      ? 'Agreement fully approved - tenancy is now active'
      : 'Agreement signature approved - deposit pending',
    tenancyWillBeActive
      ? `Your signed agreement for ${address} has been approved by the landlord. The tenancy is now active and move-in can start.`
      : `Your signed agreement for ${address} has been approved by the landlord. Upload your deposit proof and wait for landlord confirmation before move-in condition photos.`,
    tenantTenancyHref(tenancyId),
  );

  after(async () => {
    const tasks: Promise<unknown>[] = [];
    if (tenantEmail) {
      tasks.push(
        sendAgreementApprovedToTenantEmail(
          tenantEmail,
          tenantName,
          address,
          tenancyId,
          tenancyWillBeActive,
        ),
      );
    }
    if (landlordEmail) {
      tasks.push(
        sendAgreementSignedEmail(
          landlordEmail,
          landlordName,
          tenantName,
          address,
          tenancyId,
          tenancyWillBeActive,
        ),
      );
    }
    tasks.push(
      (async () => {
        const freshProof = await prisma.agreementSignatureProof.findUnique({
          where: { id: proofId },
          select: {
            id: true,
            agreementId: true,
            originalName: true,
            mimeType: true,
            fileSize: true,
            fileSha256: true,
            reviewedAt: true,
          },
        });
        if (!freshProof) return;
        const payloadHash = computeSignatureProofHash({
          fileSha256: freshProof.fileSha256,
          agreementId: freshProof.agreementId,
          proofId: freshProof.id,
          originalName: freshProof.originalName,
          mimeType: freshProof.mimeType,
          fileSize: freshProof.fileSize,
          reviewedAt: freshProof.reviewedAt,
        });
        await createAndBroadcastAnchor({
          tenancyId,
          recordType: 'SIGNATURE_PROOF',
          entityId: proofId,
          label: defaultAnchorLabel('SIGNATURE_PROOF'),
          payloadHash,
        });
      })().catch((err: unknown) => {
        console.error('[Blockchain] Signature proof anchor failed:', err);
      }),
    );
    await Promise.allSettled(tasks);
  });

  return NextResponse.json({ ok: true, status: 'SIGNED' });
}
