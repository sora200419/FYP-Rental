// PATCH /api/deposit-refund/[id]/deductions/[deductionId]
// Tenant: accept or dispute. Landlord: withdraw their own deduction.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import {
  canLandlordReviseDeduction,
  canLandlordWithdrawDeduction,
  getRefundStatusAfterDeductionRevision,
  getRefundStatusAfterDeductionWithdrawal,
} from '@/lib/depositSettlementWorkflow';
import { requireActiveSession } from '@/lib/authz';
import { tenantTenancyHref } from '@/lib/tenantLinks';

const tenantSchema = z
  .object({
    action: z.enum(['ACCEPT', 'DISPUTE']),
    disputeNote: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'DISPUTE' && (!data.disputeNote || data.disputeNote.trim().length < 5)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Please provide a dispute reason (at least 5 characters).',
        path: ['disputeNote'],
      });
    }
  });

const landlordSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('WITHDRAW') }),
  z.object({
    action: z.literal('REVISE'),
    amount: z.coerce.number().positive('Deduction amount must be greater than zero.'),
    reason: z.string().trim().min(5, 'Reason must be at least 5 characters.').max(500).optional(),
  }),
]);

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; deductionId: string }> },
) {
  const auth = await requireActiveSession(['TENANT', 'LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id, deductionId } = await params;

  // Verify the deduction exists and belongs to a tenancy this user is party to
  const deduction = await prisma.depositDeduction.findFirst({
    where: {
      id: deductionId,
      refundId: id,
      refund: {
        tenancy:
          session.user.role === 'LANDLORD'
            ? { room: { property: { landlordId: session.user.id } } }
            : { tenantId: session.user.id },
      },
    },
    select: {
      id: true,
      amount: true,
      status: true,
      reason: true,
      refund: {
        select: {
          id: true,
          tenancyId: true,
          status: true,
          tenancy: {
            select: {
              tenantId: true,
              room: { select: { property: { select: { landlordId: true } } } },
            },
          },
        },
      },
    },
  });

  if (!deduction) return NextResponse.json({ error: 'Deduction not found' }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const landlordSettlementLink = `/dashboard/landlord/tenancies/${deduction.refund.tenancyId}/deposit-settlement`;

  if (session.user.role === 'TENANT') {
    const parsed = tenantSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const newStatus = parsed.data.action === 'ACCEPT' ? 'ACCEPTED' : 'DISPUTED';

    const txResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "DepositRefund" WHERE id = ${id} FOR UPDATE`;

      const freshRefund = await tx.depositRefund.findUnique({
        where: { id },
        select: { status: true, originalAmount: true },
      });
      if (!freshRefund || freshRefund.status === 'PAID') {
        return {
          error: 'This deposit refund has already been paid and can no longer be modified.',
          refundAfter: null,
        };
      }

      const updatedDeduction = await tx.depositDeduction.updateMany({
        where: { id: deductionId, refundId: id, status: 'PROPOSED' },
        data: {
          status: newStatus,
          tenantDisputeNote: parsed.data.action === 'DISPUTE' ? parsed.data.disputeNote ?? null : null,
        },
      });
      if (updatedDeduction.count === 0) {
        return { error: 'Deduction already responded to', refundAfter: null };
      }

      const freshDeductions = await tx.depositDeduction.findMany({
        where: { refundId: id },
        select: { id: true, status: true, amount: true },
      });

      const nonWithdrawn = freshDeductions.filter((d) => d.status !== 'WITHDRAWN');
      const allResolved = nonWithdrawn.every((d) => ['ACCEPTED', 'DISPUTED'].includes(d.status));

      if (!allResolved) {
        const refundAfter = await tx.depositRefund.update({
          where: { id },
          data: { status: 'IN_REVIEW' },
        });
        return { error: null, refundAfter };
      }

      const hasDispute = nonWithdrawn.some((d) => d.status === 'DISPUTED');
      const originalSen = Math.round(Number(freshRefund.originalAmount) * 100);
      const totalDeductionsSen = nonWithdrawn.reduce(
        (sum, d) => sum + Math.round(Number(d.amount) * 100),
        0,
      );
      const refundAmount = Math.max(0, originalSen - totalDeductionsSen) / 100;

      const refundAfter = await tx.depositRefund.update({
        where: { id },
        data: { status: hasDispute ? 'DISPUTED' : 'AGREED', refundAmount },
      });
      return { error: null, refundAfter };
    });

    if (txResult.error || !txResult.refundAfter) {
      return NextResponse.json({ error: txResult.error }, { status: 409 });
    }

    const landlordId = deduction.refund.tenancy.room.property.landlordId;
    const responseLabel = parsed.data.action === 'ACCEPT' ? 'accepted' : 'disputed';
    const isAgreed = txResult.refundAfter.status === 'AGREED';

    await createNotification(
      landlordId,
      'DEPOSIT_DEDUCTION_FILED',
      isAgreed
        ? 'All deductions agreed — please arrange deposit refund'
        : `Tenant ${responseLabel} a deduction`,
      isAgreed
        ? `Your tenant ${responseLabel} "${deduction.reason}" (RM ${Number(deduction.amount).toFixed(2)}). All deductions are now agreed — please arrange the deposit settlement.`
        : `Your tenant has ${responseLabel} the deduction "${deduction.reason}" (RM ${Number(deduction.amount).toFixed(2)}).`,
      landlordSettlementLink,
    );

    const updated = await prisma.depositDeduction.findUnique({ where: { id: deductionId } });
    return NextResponse.json({ deduction: updated, refund: txResult.refundAfter });
  }

  // Landlord withdrawing or revising
  const parsed = landlordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  if (parsed.data.action === 'REVISE') {
    const revisedSen = Math.round(parsed.data.amount * 100);
    const revisedReason = parsed.data.reason;
    if (revisedSen <= 0) {
      return NextResponse.json(
        { error: 'Deduction amount must be at least RM 0.01.' },
        { status: 400 },
      );
    }

    const reviseResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "DepositRefund" WHERE id = ${id} FOR UPDATE`;

      const freshRefund = await tx.depositRefund.findUnique({
        where: { id },
        select: {
          status: true,
          originalAmount: true,
          deductions: { select: { id: true, amount: true, status: true, reason: true } },
        },
      });
      if (!freshRefund || freshRefund.status === 'PAID') {
        return {
          status: 409 as const,
          error: 'This deposit refund has already been paid and can no longer be modified.',
          deduction: null,
          refund: null,
        };
      }

      const freshDeduction = freshRefund.deductions.find((d) => d.id === deductionId);
      if (!freshDeduction || !canLandlordReviseDeduction(freshDeduction.status)) {
        return {
          status: 409 as const,
          error: 'Only proposed or disputed deductions can be revised.',
          deduction: null,
          refund: null,
        };
      }

      const originalSen = Math.round(Number(freshRefund.originalAmount) * 100);
      const otherActiveSen = freshRefund.deductions
        .filter((d) => d.status !== 'WITHDRAWN' && d.id !== deductionId)
        .reduce((sum, d) => sum + Math.round(Number(d.amount) * 100), 0);

      if (otherActiveSen + revisedSen > originalSen) {
        return {
          status: 400 as const,
          error: `Total deductions cannot exceed the original deposit (RM ${(originalSen / 100).toFixed(2)}).`,
          deduction: null,
          refund: null,
        };
      }

      const updatedDeduction = await tx.depositDeduction.update({
        where: { id: deductionId },
        data: {
          amount: revisedSen / 100,
          ...(revisedReason ? { reason: revisedReason } : {}),
          status: 'PROPOSED',
          tenantDisputeNote: null,
        },
      });

      const refundStatus = getRefundStatusAfterDeductionRevision(freshRefund.status);
      const refund = await tx.depositRefund.update({
        where: { id },
        data: {
          refundAmount: Math.max(0, originalSen - (otherActiveSen + revisedSen)) / 100,
          status: refundStatus,
        },
      });

      return { status: 200 as const, error: null, deduction: updatedDeduction, refund };
    });

    if (reviseResult.error || !reviseResult.refund || !reviseResult.deduction) {
      return NextResponse.json({ error: reviseResult.error }, { status: reviseResult.status });
    }

    await createNotification(
      deduction.refund.tenancy.tenantId,
      'DEPOSIT_DEDUCTION_FILED',
      'Deposit deduction revised',
      `Your landlord revised the deduction "${reviseResult.deduction.reason}" to RM ${(revisedSen / 100).toFixed(2)}. Please review and respond.`,
      tenantTenancyHref(deduction.refund.tenancyId),
    );

    return NextResponse.json({
      deduction: reviseResult.deduction,
      refund: reviseResult.refund,
    });
  }

  const withdrawResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "DepositRefund" WHERE id = ${id} FOR UPDATE`;

    const freshRefund = await tx.depositRefund.findUnique({
      where: { id },
      select: {
        status: true,
        originalAmount: true,
        deductions: { select: { id: true, amount: true, status: true } },
      },
    });
    if (!freshRefund || freshRefund.status === 'PAID') {
      return {
        error: 'This deposit refund has already been paid and can no longer be modified.',
        refund: null,
      };
    }

    const freshDeduction = freshRefund.deductions.find((d) => d.id === deductionId);
    if (!freshDeduction || !canLandlordWithdrawDeduction(freshDeduction.status)) {
      return {
        error: 'Only proposed or disputed deductions can be withdrawn.',
        refund: null,
      };
    }

    await tx.depositDeduction.update({
      where: { id: deductionId },
      data: { status: 'WITHDRAWN' },
    });

    const originalSen = Math.round(Number(freshRefund.originalAmount) * 100);
    const remainingSen = freshRefund.deductions
      .filter((d) => d.status !== 'WITHDRAWN' && d.id !== deductionId)
      .reduce((sum, d) => sum + Math.round(Number(d.amount) * 100), 0);

    const refundStatus = getRefundStatusAfterDeductionWithdrawal(
      freshRefund.status,
      freshRefund.deductions,
      deductionId,
    );

    const refund = await tx.depositRefund.update({
      where: { id },
      data: {
        refundAmount: Math.max(0, originalSen - remainingSen) / 100,
        status: refundStatus,
      },
    });

    return { error: null, refund };
  });

  if (withdrawResult.error || !withdrawResult.refund) {
    return NextResponse.json({ error: withdrawResult.error }, { status: 409 });
  }

  await createNotification(
    deduction.refund.tenancy.tenantId,
    'DEPOSIT_DEDUCTION_FILED',
    'Deposit deduction withdrawn',
    `Your landlord withdrew the deduction "${deduction.reason}" (RM ${Number(deduction.amount).toFixed(2)}).`,
    tenantTenancyHref(deduction.refund.tenancyId),
  );

  const updated = await prisma.depositDeduction.findUnique({ where: { id: deductionId } });
  return NextResponse.json({ deduction: updated, refund: withdrawResult.refund });
}
