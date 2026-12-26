import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { buildRentScheduleEntries } from '@/lib/payments';
import { getTenancyStatusAfterDepositApproval, isZeroDeposit } from '@/lib/tenancyLifecycle';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: tenancyId } = await params;
  let body: { action: string; rejectionReason?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { action, rejectionReason } = body;

  if (action !== 'APPROVE' && action !== 'REJECT') {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  }

  const tenancy = await prisma.tenancy.findUnique({
    where: { id: tenancyId },
    select: {
      id: true,
      tenantId: true,
      depositAmount: true,
      depositStatus: true,
      room: {
        select: {
          property: { select: { landlordId: true, address: true } },
        },
      },
    },
  });

  if (!tenancy || tenancy.room.property.landlordId !== session.user.id) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  if (isZeroDeposit(tenancy.depositAmount)) {
    return NextResponse.json(
      { error: 'No security deposit is required for this tenancy.' },
      { status: 400 },
    );
  }

  if (tenancy.depositStatus !== 'UNDER_REVIEW') {
    return NextResponse.json(
      { error: 'Deposit is not under review' },
      { status: 409 },
    );
  }

  if (action === 'APPROVE') {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenancy" WHERE id = ${tenancyId} FOR UPDATE`;

      const fresh = await tx.tenancy.findUnique({
        where: { id: tenancyId },
        select: {
          status: true,
          depositAmount: true,
          depositStatus: true,
          startDate: true,
          endDate: true,
          monthlyRent: true,
          agreement: { select: { status: true } },
          agreementPreferences: { select: { rentDueDay: true } },
        },
      });

      if (!fresh || isZeroDeposit(fresh.depositAmount) || fresh.depositStatus !== 'UNDER_REVIEW') {
        return { conflict: true as const, tenancyWillBeActive: false };
      }

      const nextTenancyStatus = getTenancyStatusAfterDepositApproval({
        currentTenancyStatus: fresh.status,
        agreementStatus: fresh.agreement?.status,
      });
      const tenancyWillBeActive = nextTenancyStatus === 'ACTIVE';

      await tx.tenancy.update({
        where: { id: tenancyId },
        data: {
          depositStatus: 'PAID',
          depositRejectionReason: null,
          status: nextTenancyStatus,
        },
      });

      if (tenancyWillBeActive) {
        const scheduledPayments = buildRentScheduleEntries(
          tenancyId,
          new Date(fresh.startDate),
          new Date(fresh.endDate),
          fresh.monthlyRent,
          fresh.agreementPreferences?.rentDueDay ?? null,
        );
        if (scheduledPayments.length > 0) {
          await tx.rentPayment.createMany({
            data: scheduledPayments,
            skipDuplicates: true,
          });
        }
      }

      return { conflict: false as const, tenancyWillBeActive };
    });

    if (result.conflict) {
      return NextResponse.json(
        { error: 'Deposit is not under review' },
        { status: 409 },
      );
    }

    await createNotification(
      tenancy.tenantId,
      'DEPOSIT_PROOF_APPROVED',
      result.tenancyWillBeActive
        ? 'Deposit confirmed - tenancy is now active'
        : 'Deposit confirmed',
      result.tenancyWillBeActive
        ? `Your deposit payment for ${tenancy.room.property.address} has been confirmed by your landlord. The tenancy is now active and move-in condition photos can start.`
        : `Your deposit payment for ${tenancy.room.property.address} has been confirmed by your landlord.`,
      tenantTenancyHref(tenancyId),
    );
  } else {
    if (!rejectionReason || rejectionReason.trim().length < 10) {
      return NextResponse.json(
        { error: 'Rejection reason must be at least 10 characters' },
        { status: 400 },
      );
    }

    const updated = await prisma.tenancy.updateMany({
      where: { id: tenancyId, depositStatus: 'UNDER_REVIEW' },
      data: {
        depositStatus: 'REJECTED',
        depositRejectionReason: rejectionReason.trim(),
      },
    });
    if (updated.count === 0) {
      return NextResponse.json(
        { error: 'Deposit is not under review' },
        { status: 409 },
      );
    }

    await createNotification(
      tenancy.tenantId,
      'DEPOSIT_PROOF_REJECTED',
      'Deposit proof rejected',
      `Your deposit proof for ${tenancy.room.property.address} was rejected. Reason: ${rejectionReason.trim()}`,
      tenantTenancyHref(tenancyId),
    );
  }

  return NextResponse.json({ ok: true });
}
