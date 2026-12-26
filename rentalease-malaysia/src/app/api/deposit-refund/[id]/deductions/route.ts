// POST /api/deposit-refund/[id]/deductions — landlord adds a deduction
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';

const deductionSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
  amount: z.number().positive().max(99_999_999.99),
  photoIds: z.array(z.string().min(1)).max(20).default([]),
});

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
      tenancy: { room: { property: { landlordId: session.user.id } } },
    },
    select: {
      id: true,
      tenancyId: true,
      status: true,
      tenancy: { select: { tenantId: true } },
    },
  });

  if (!refund) return NextResponse.json({ error: 'Refund not found' }, { status: 404 });
  if (refund.status !== 'PROPOSED' && refund.status !== 'IN_REVIEW') {
    return NextResponse.json({ error: 'Refund is not editable in its current status' }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = deductionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const uniquePhotoIds = Array.from(new Set(parsed.data.photoIds));
  if (uniquePhotoIds.length > 0) {
    const validPhotos = await prisma.conditionPhoto.findMany({
      where: {
        id: { in: uniquePhotoIds },
        report: { tenancyId: refund.tenancyId },
      },
      select: { id: true },
    });
    if (validPhotos.length !== uniquePhotoIds.length) {
      return NextResponse.json(
        { error: 'One or more attached condition photos do not belong to this tenancy.' },
        { status: 400 },
      );
    }
  }

  const amountSen = Math.round(parsed.data.amount * 100);
  const roundedAmount = amountSen / 100;

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "DepositRefund" WHERE id = ${id} FOR UPDATE`;

    const fresh = await tx.depositRefund.findUnique({
      where: { id },
      select: {
        status: true,
        originalAmount: true,
        deductions: { select: { amount: true, status: true } },
      },
    });
    if (!fresh || (fresh.status !== 'PROPOSED' && fresh.status !== 'IN_REVIEW')) {
      return {
        error: 'Refund is not editable in its current status',
        status: 409 as const,
        deduction: null,
      };
    }

    const originalSen = Math.round(Number(fresh.originalAmount) * 100);
    const currentSen = fresh.deductions
      .filter((d) => d.status !== 'WITHDRAWN')
      .reduce((sum, d) => sum + Math.round(Number(d.amount) * 100), 0);

    if (currentSen + amountSen > originalSen) {
      return {
        error: 'Total deductions cannot exceed the security deposit amount.',
        status: 400 as const,
        deduction: null,
      };
    }

    const deduction = await tx.depositDeduction.create({
      data: {
        refundId: id,
        reason: parsed.data.reason,
        amount: roundedAmount,
        photoIds: JSON.stringify(uniquePhotoIds),
        status: 'PROPOSED',
      },
    });

    await tx.depositRefund.update({
      where: { id },
      data: { refundAmount: (originalSen - (currentSen + amountSen)) / 100 },
    });

    return { error: null, status: 201 as const, deduction };
  });

  if (txResult.error || !txResult.deduction) {
    return NextResponse.json({ error: txResult.error }, { status: txResult.status });
  }

  await createNotification(
    refund.tenancy.tenantId,
    'DEPOSIT_DEDUCTION_FILED',
    'New deposit deduction added',
    `Your landlord has added a deduction of RM ${roundedAmount.toFixed(2)}: ${parsed.data.reason}. Please review and respond.`,
    tenantTenancyHref(refund.tenancyId),
  );

  return NextResponse.json({ deduction: txResult.deduction }, { status: 201 });
}
