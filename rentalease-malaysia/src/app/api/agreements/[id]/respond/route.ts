// src/app/api/agreements/[id]/respond/route.ts
import crypto from 'crypto';
import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  buildAgreementEvent,
  formatChangeRequestSummary,
  normalizeChangeRequest,
} from '@/lib/agreements/history';
import { createNotification } from '@/lib/notifications';
import { sendSystemMessage } from '@/lib/messages';
import { createAndBroadcastAnchor, defaultAnchorLabel } from '@/lib/blockchainAnchors';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';
import { extractClientIp } from '@/lib/requestIp';

const MAX_CHANGE_REQUESTS = 20;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { action, negotiationNotes, signedAcknowledged, changeRequests } = body;

  if (!['SIGN', 'REQUEST_CHANGES'].includes(action)) {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  }

  if (action === 'SIGN' && signedAcknowledged !== true) {
    return NextResponse.json(
      { error: 'Please acknowledge the agreement before signing.' },
      { status: 400 },
    );
  }

  const normalizedRequests =
    action === 'REQUEST_CHANGES' && Array.isArray(changeRequests)
      ? changeRequests
          .slice(0, MAX_CHANGE_REQUESTS)
          .map((reqItem) =>
            normalizeChangeRequest({
              category: String(reqItem?.category ?? '').slice(0, 100),
              requestedChange: String(reqItem?.requestedChange ?? '').slice(0, 2000),
              reason: String(reqItem?.reason ?? '').slice(0, 2000),
              note:
                reqItem?.note === undefined || reqItem?.note === null
                  ? null
                  : String(reqItem.note).slice(0, 2000),
            }),
          )
          .filter(
            (reqItem) =>
              reqItem.category &&
              reqItem.requestedChange &&
              reqItem.reason,
          )
      : [];

  if (action === 'REQUEST_CHANGES' && normalizedRequests.length === 0) {
    return NextResponse.json(
      { error: 'Add at least one structured change request before sending.' },
      { status: 400 },
    );
  }

  const agreement = await prisma.agreement.findUnique({
    where: { id },
    include: {
      tenancy: {
        include: {
          tenant: { select: { id: true, name: true } },
          authorizedSignatoryUser: { select: { id: true, name: true } },
          room: {
            include: {
              property: {
                select: { landlordId: true, address: true },
              },
            },
          },
          agreementPreferences: { select: { rentDueDay: true } },
        },
      },
    },
  });

  if (!agreement) {
    return NextResponse.json({ error: 'Agreement not found' }, { status: 404 });
  }

  if (agreement.tenancy.tenantId !== session.user.id) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }

  if (
    agreement.tenancy.leasePartyType === 'CORPORATE' &&
    agreement.tenancy.authorizedSignatoryUserId !== session.user.id
  ) {
    return NextResponse.json(
      {
        error:
          'Only the authorized signatory can complete the legal agreement response for this corporate tenancy.',
      },
      { status: 403 },
    );
  }

  if (agreement.status !== 'FINALIZED') {
    return NextResponse.json(
      { error: 'This agreement is not in a state that can be responded to' },
      { status: 409 },
    );
  }

  const landlordId = agreement.tenancy.room.property.landlordId;
  const propertyAddress = agreement.tenancy.room.property.address;
  const tenantName = agreement.tenancy.tenant.name;
  const signerLabel =
    agreement.tenancy.leasePartyType === 'CORPORATE'
      ? agreement.tenancy.authorizedSignatoryName ?? tenantName
      : tenantName;

  if (action === 'SIGN') {
    const signedByIp = extractClientIp(request.headers);

    const signResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Agreement" WHERE id = ${id} FOR UPDATE`;
      const fresh = await tx.agreement.findUnique({
        where: { id },
        select: { status: true, rawContent: true },
      });
      if (!fresh || fresh.status !== 'FINALIZED') {
        return { conflict: true as const, contentHash: null };
      }

      const contentHash = crypto
        .createHash('sha256')
        .update(fresh.rawContent)
        .digest('hex');

      await tx.agreement.update({
        where: { id },
        data: {
          status: 'PENDING_SIGNATURE_PROOF',
          contentHash,
          signedAt: new Date(),
          signedByIp,
          signedAcknowledged,
        },
      });

      await tx.agreementEvent.create({
        data: buildAgreementEvent({
          agreementId: id,
          type: 'DIGITAL_SIGNED',
          actorRole: 'TENANT',
          actorUserId: session.user.id,
          summary:
            agreement.tenancy.leasePartyType === 'CORPORATE'
              ? 'Authorized signatory completed the digital signature. Signed hard-copy proof is still pending landlord review.'
              : 'Tenant completed the digital signature. Signed hard-copy proof is still pending landlord review.',
        }),
      });

      return { conflict: false as const, contentHash };
    });

    if (signResult.conflict || !signResult.contentHash) {
      return NextResponse.json(
        { error: 'This agreement is not in a state that can be responded to' },
        { status: 409 },
      );
    }

    const contentHash = signResult.contentHash;

    await createNotification(
      landlordId,
      'AGREEMENT_SIGNED',
      agreement.tenancy.leasePartyType === 'CORPORATE'
        ? 'Authorized signatory completed digital signing'
        : 'Tenant completed digital signing',
      `${signerLabel} completed the digital signature for ${propertyAddress}. The tenancy is still pending the signed hard-copy upload and your approval.`,
      `/dashboard/landlord/tenancies/${agreement.tenancyId}`,
    );

    await createNotification(
      session.user.id,
      'AGREEMENT_SIGNED',
      'Upload your signed hard copy to finish the agreement',
      `Your digital signature for ${propertyAddress} was recorded. Upload the signed hard-copy PDF or image so the landlord can approve it before the tenancy starts.`,
      tenantTenancyHref(agreement.tenancyId),
    );

    after(async () => {
      try {
        await createAndBroadcastAnchor({
          tenancyId: agreement.tenancyId,
          recordType: 'AGREEMENT_TEXT',
          entityId: id,
          label: defaultAnchorLabel('AGREEMENT_TEXT'),
          payloadHash: contentHash,
        });
      } catch (err) {
        console.error('[Blockchain] Anchor failed:', err);
      }
    });

    return NextResponse.json({ ok: true, status: 'PENDING_SIGNATURE_PROOF' });
  }

  const safeNegotiationNotes =
    typeof negotiationNotes === 'string' ? negotiationNotes.slice(0, 4000) : null;
  const compiledNotes = formatChangeRequestSummary(
    normalizedRequests,
    safeNegotiationNotes,
  );

  const changeResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Agreement" WHERE id = ${id} FOR UPDATE`;
    const fresh = await tx.agreement.findUnique({
      where: { id },
      select: { status: true, negotiationRound: true },
    });
    if (!fresh || fresh.status !== 'FINALIZED') {
      return { conflict: true as const, round: 0 };
    }

    const updated = await tx.agreement.update({
      where: { id },
      data: {
        status: 'NEGOTIATING',
        negotiationNotes: compiledNotes,
        negotiationRound: { increment: 1 },
      },
      select: { negotiationRound: true },
    });

    await tx.agreementChangeRequest.createMany({
      data: normalizedRequests.map((changeRequest) => ({
        agreementId: id,
        category: changeRequest.category,
        requestedChange: changeRequest.requestedChange,
        reason: changeRequest.reason,
        note: changeRequest.note,
        createdByUserId: session.user.id,
      })),
    });

    await tx.agreementEvent.create({
      data: buildAgreementEvent({
        agreementId: id,
        type: 'REQUESTED_CHANGES',
        actorRole: 'TENANT',
        actorUserId: session.user.id,
        summary:
          agreement.tenancy.leasePartyType === 'CORPORATE'
            ? `Authorized signatory requested ${normalizedRequests.length} structured agreement change(s).`
            : `Tenant requested ${normalizedRequests.length} structured agreement change(s).`,
      }),
    });

    return { conflict: false as const, round: updated.negotiationRound };
  });

  if (changeResult.conflict) {
    return NextResponse.json(
      { error: 'This agreement is not in a state that can be responded to' },
      { status: 409 },
    );
  }

  await sendSystemMessage(
    agreement.tenancyId,
    session.user.id,
    landlordId,
    `${agreement.tenancy.leasePartyType === 'CORPORATE' ? 'Authorized signatory' : 'Tenant'} requested agreement changes (Round ${changeResult.round}):\n\n${compiledNotes}`,
  );

  await createNotification(
    landlordId,
    'AGREEMENT_CHANGES_REQUESTED',
    agreement.tenancy.leasePartyType === 'CORPORATE'
      ? 'Authorized signatory requested agreement changes'
      : 'Tenant requested agreement changes',
    `${signerLabel} requested changes to the agreement for ${propertyAddress}. Please review their notes and regenerate.`,
    `/dashboard/landlord/tenancies/${agreement.tenancyId}`,
  );

  return NextResponse.json({ ok: true, status: 'NEGOTIATING' });
}
