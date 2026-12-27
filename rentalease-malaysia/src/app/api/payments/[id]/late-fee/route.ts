// PATCH /api/payments/[id]/late-fee
// Allows a landlord to waive or restore the contract-calculated late fee on an unpaid rent installment.
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { logAudit, getIp } from '@/lib/audit';
import { createNotification } from '@/lib/notifications';
import { formatRentMonthLabel } from '@/lib/rentReminders';

const bodySchema = z.object({
  action: z.enum(['waive', 'restore']),
  note: z.string().trim().max(300, 'Note must be 300 characters or fewer').optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request body' },
      { status: 400 },
    );
  }

  const { id } = await params;
  const payment = await prisma.rentPayment.findFirst({
    where: {
      id,
      tenancy: {
        room: { property: { landlordId: session.user.id } },
      },
    },
    select: {
      id: true,
      dueDate: true,
      status: true,
      lateFeeWaivedAt: true,
      tenancy: {
        select: {
          tenantId: true,
          room: { select: { property: { select: { address: true } } } },
        },
      },
    },
  });

  if (!payment) {
    return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
  }

  if (payment.status === 'PAID' || payment.status === 'WAIVED') {
    return NextResponse.json(
      { error: 'Late fee cannot be modified on a paid or waived payment.' },
      { status: 409 },
    );
  }

  const isWaive = parsed.data.action === 'waive';
  const now = new Date();
  const note = parsed.data.note?.trim() || null;

  const updated = await prisma.rentPayment.update({
    where: { id: payment.id },
    data: isWaive
      ? {
          lateFeeWaivedAt: now,
          lateFeeWaivedById: session.user.id,
          lateFeeWaiveNote: note,
        }
      : {
          lateFeeWaivedAt: null,
          lateFeeWaivedById: null,
          lateFeeWaiveNote: null,
        },
    select: { id: true, lateFeeWaivedAt: true, lateFeeWaiveNote: true },
  });

  await logAudit({
    actorId: session.user.id,
    action: isWaive ? 'LATE_FEE_WAIVED' : 'LATE_FEE_RESTORED',
    entityName: 'RentPayment',
    entityId: payment.id,
    previousData: { lateFeeWaivedAt: payment.lateFeeWaivedAt },
    ipAddress: getIp(request),
    reason: note ?? undefined,
  });

  if (isWaive) {
    const monthLabel = formatRentMonthLabel(payment.dueDate);
    await createNotification(
      payment.tenancy.tenantId,
      'LATE_FEE_WAIVED',
      `Late fee waived for ${monthLabel}`,
      `Your landlord waived the late payment fee for ${payment.tenancy.room.property.address} (${monthLabel}).`,
      '/dashboard/tenant/payments',
    );
  }

  return NextResponse.json({
    ok: true,
    lateFeeWaivedAt: updated.lateFeeWaivedAt?.toISOString() ?? null,
    lateFeeWaiveNote: updated.lateFeeWaiveNote,
  });
}
