// src/app/api/agreements/[id]/finalize/route.ts
import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import {
  buildAgreementEvent,
  isFinalizeBlocked,
} from '@/lib/agreements/history';
import { createNotification } from '@/lib/notifications';
import { sendAgreementReadyEmail } from '@/lib/email';
import { tenantTenancyHref } from '@/lib/tenantLinks';

function isStrictIsoDate(value: string): boolean {
  const [y, m, d] = value.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const confirmedTermsSchema = z
  .object({
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD')
      .refine(isStrictIsoDate, 'startDate is not a valid calendar date'),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD')
      .refine(isStrictIsoDate, 'endDate is not a valid calendar date'),
    monthlyRent: z.coerce
      .number()
      .positive('Monthly rent must be greater than 0'),
    depositAmount: z.coerce
      .number()
      .min(0, 'Deposit amount must be 0 or more'),
  })
  .refine((d) => d.endDate > d.startDate, {
    message: 'End date must be after start date',
    path: ['endDate'],
  });

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const reviewedRedFlags = body?.reviewedRedFlags === true;

  const confirmedTermsResult = confirmedTermsSchema.safeParse(body?.confirmedTerms);
  if (!confirmedTermsResult.success) {
    return NextResponse.json(
      { error: confirmedTermsResult.error.issues[0]?.message ?? 'Invalid confirmedTerms' },
      { status: 400 },
    );
  }
  const { startDate, endDate, monthlyRent, depositAmount } = confirmedTermsResult.data;

  const agreement = await prisma.agreement.findUnique({
    where: { id },
    include: {
      changeRequests: {
        where: { status: 'PENDING' },
        select: { id: true },
      },
      tenancy: {
        select: {
          id: true,
          status: true,
          depositStatus: true,
          depositAmount: true,
          leasePartyType: true,
          companyName: true,
          authorizedSignatoryIC: true,
          authorizedSignatoryName: true,
          authorizedSignatoryUser: {
            select: { id: true, name: true, email: true, icNumber: true },
          },
          tenant: { select: { id: true, name: true, email: true, icNumber: true } },
          agreementPreferences: { select: { isComplete: true } },
          room: {
            include: {
              property: {
                select: {
                  landlordId: true,
                  address: true,
                  landlord: { select: { icNumber: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!agreement) {
    return NextResponse.json({ error: 'Agreement not found' }, { status: 404 });
  }

  if (agreement.tenancy.room.property.landlordId !== session.user.id) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }

  if (!['DRAFT', 'NEGOTIATING'].includes(agreement.status)) {
    return NextResponse.json(
      { error: 'Agreement cannot be finalized from its current status' },
      { status: 409 },
    );
  }

  if (agreement.tenancy.status !== 'PENDING') {
    return NextResponse.json(
      {
        error:
          agreement.tenancy.status === 'ACTIVE'
            ? 'Agreement terms cannot be finalized or overwritten after the tenancy is already active.'
            : 'Agreement cannot be finalized from the tenancy’s current status.',
      },
      { status: 409 },
    );
  }

  const existingDepositSen = Math.round(Number(agreement.tenancy.depositAmount) * 100);
  const confirmedDepositSen = Math.round(depositAmount * 100);
  if (
    (agreement.tenancy.depositStatus === 'UNDER_REVIEW' ||
      agreement.tenancy.depositStatus === 'PAID') &&
    confirmedDepositSen !== existingDepositSen
  ) {
    return NextResponse.json(
      {
        error:
          'Security deposit amount cannot be changed after deposit proof has been submitted or approved.',
      },
      { status: 409 },
    );
  }

  const hasLandlordIc = Boolean(agreement.tenancy.room.property.landlord.icNumber?.trim());
  const isCorporate = agreement.tenancy.leasePartyType === 'CORPORATE';
  const hasTenantIdentity = isCorporate
    ? Boolean(agreement.tenancy.companyName?.trim()) &&
      Boolean(
        agreement.tenancy.authorizedSignatoryIC?.trim() ||
          agreement.tenancy.authorizedSignatoryUser?.icNumber?.trim() ||
          agreement.tenancy.tenant.icNumber?.trim(),
      )
    : Boolean(agreement.tenancy.tenant.icNumber?.trim());

  const checklist = isFinalizeBlocked({
    hasRawContent: agreement.rawContent.trim().length > 0,
    isWizardComplete: agreement.tenancy.agreementPreferences?.isComplete === true,
    hasReviewedRedFlags: reviewedRedFlags,
    unresolvedStructuredRequests: agreement.changeRequests.length,
    hasRequiredIdentityData: hasLandlordIc && hasTenantIdentity,
    isFinalizableStatus: true,
  });

  if (checklist.blocked) {
    return NextResponse.json(
      {
        error: 'Agreement is not ready to finalize yet.',
        checklist,
      },
      { status: 409 },
    );
  }

  const txOutcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Tenancy" WHERE id = ${agreement.tenancy.id} FOR UPDATE`;

    const freshTenancy = await tx.tenancy.findUnique({
      where: { id: agreement.tenancy.id },
      select: { status: true, depositStatus: true, depositAmount: true },
    });
    if (!freshTenancy || freshTenancy.status !== 'PENDING') {
      return 'tenancy_state' as const;
    }

    const freshDepositSen = Math.round(Number(freshTenancy.depositAmount) * 100);
    if (
      (freshTenancy.depositStatus === 'UNDER_REVIEW' ||
        freshTenancy.depositStatus === 'PAID') &&
      confirmedDepositSen !== freshDepositSen
    ) {
      return 'deposit_locked' as const;
    }

    const { count } = await tx.agreement.updateMany({
      where: { id, status: { in: ['DRAFT', 'NEGOTIATING'] } },
      data: { status: 'FINALIZED' },
    });
    if (count === 0) {
      return 'already_finalized' as const;
    }

    const resetRejectedDeposit =
      confirmedDepositSen === 0 && freshTenancy.depositStatus === 'REJECTED';

    await tx.tenancy.update({
      where: { id: agreement.tenancy.id },
      data: {
        startDate: new Date(`${startDate}T00:00:00.000Z`),
        endDate: new Date(`${endDate}T00:00:00.000Z`),
        monthlyRent,
        depositAmount,
        ...(resetRejectedDeposit
          ? { depositStatus: 'PENDING', depositRejectionReason: null }
          : {}),
      },
    });

    await tx.agreementChangeRequest.updateMany({
      where: { agreementId: id, status: 'PENDING' },
      data: { status: 'RESOLVED', resolvedAt: new Date() },
    });

    await tx.agreementEvent.create({
      data: buildAgreementEvent({
        agreementId: id,
        type: 'FINALIZED',
        actorRole: 'LANDLORD',
        actorUserId: session.user.id,
        summary: 'Landlord finalized the agreement for tenant review.',
        metadata: {
          confirmedTerms: { startDate, endDate, monthlyRent, depositAmount },
          previousStatus: agreement.status,
        },
      }),
    });

    return 'ok' as const;
  });

  if (txOutcome !== 'ok') {
    const message =
      txOutcome === 'deposit_locked'
        ? 'Security deposit amount cannot be changed after deposit proof has been submitted or approved.'
        : txOutcome === 'tenancy_state'
          ? 'Agreement terms cannot be finalized because the tenancy is no longer pending.'
          : 'Agreement was finalized by another request — refresh to see the latest state.';
    return NextResponse.json({ error: message }, { status: 409 });
  }

  const recipientUserId =
    agreement.tenancy.authorizedSignatoryUser?.id ?? agreement.tenancy.tenant.id;
  const recipientEmail =
    agreement.tenancy.authorizedSignatoryUser?.email ?? agreement.tenancy.tenant.email;
  const recipientName =
    agreement.tenancy.authorizedSignatoryUser?.name ??
    agreement.tenancy.authorizedSignatoryName ??
    agreement.tenancy.tenant.name ??
    'Tenant';

  await createNotification(
    recipientUserId,
    'AGREEMENT_READY',
    'Your agreement is ready to review',
    `Your tenancy agreement for ${agreement.tenancy.room.property.address} has been finalized and is ready for your review and signature.`,
    tenantTenancyHref(agreement.tenancyId),
  );

  after(() => {
    sendAgreementReadyEmail(
      recipientEmail,
      recipientName,
      agreement.tenancy.room.property.address,
      agreement.tenancyId,
    ).catch((err) => console.error('[finalize] agreement-ready email failed:', err));
  });

  return NextResponse.json({ ok: true, checklist });
}
