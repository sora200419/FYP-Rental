// src/app/api/payments/[id]/verify/route.ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireActiveSession } from '@/lib/authz';
import { parseJson } from '@/lib/apiHelpers';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { sendPaymentApprovedEmail, sendPaymentRejectedEmail } from '@/lib/email';
import { formatRentMonthLabel } from '@/lib/rentReminders';
import { runAfterResponse } from '@/lib/runAfter';

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('APPROVE') }),
  z.object({
    action: z.literal('REJECT'),
    rejectionReason: z
      .string()
      .trim()
      .min(1, 'Please provide a reason for rejection')
      .max(500, 'Rejection reason must be 500 characters or fewer'),
  }),
]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: paymentId } = await params;
  const parsed = await parseJson(request, bodySchema, 'Invalid request body');
  if (!parsed.ok) return parsed.response;

  const payment = await prisma.rentPayment.findUnique({
    where: { id: paymentId },
    include: {
      tenancy: {
        include: {
          tenant: { select: { id: true, name: true, email: true } },
          authorizedSignatoryUser: { select: { id: true, name: true, email: true } },
          room: {
            include: {
              property: { select: { landlordId: true, address: true } },
            },
          },
        },
      },
    },
  });

  if (!payment) {
    return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
  }
  if (payment.tenancy.room.property.landlordId !== session.user.id) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }
  if (payment.status !== 'UNDER_REVIEW') {
    return NextResponse.json(
      { error: 'This payment is not awaiting verification' },
      { status: 409 },
    );
  }

  const recipient =
    payment.tenancy.leasePartyType === 'CORPORATE' &&
    payment.tenancy.authorizedSignatoryUser
      ? payment.tenancy.authorizedSignatoryUser
      : payment.tenancy.tenant;
  const tenantId = recipient.id;
  const tenantEmail = recipient.email;
  const tenantName = recipient.name ?? 'Tenant';
  const propertyAddress = payment.tenancy.room.property.address;
  const amountStr = Number(payment.amount).toFixed(2);
  const monthStr = formatRentMonthLabel(payment.dueDate);

  if (parsed.data.action === 'APPROVE') {
    const { count } = await prisma.rentPayment.updateMany({
      where: { id: paymentId, status: 'UNDER_REVIEW' },
      data: { status: 'PAID', paidDate: new Date(), rejectionReason: null },
    });
    if (count === 0) {
      return NextResponse.json(
        { error: 'This payment was already actioned — refresh to see the latest state.' },
        { status: 409 },
      );
    }

    await createNotification(
      tenantId,
      'PAYMENT_APPROVED',
      'Payment approved',
      `Your payment for ${propertyAddress} has been approved.`,
      '/dashboard/tenant/payments',
    );
    runAfterResponse(
      () => sendPaymentApprovedEmail(tenantEmail, tenantName, amountStr, monthStr),
      'payments/verify-approve-email',
    );
    return NextResponse.json({ ok: true, status: 'PAID' });
  }

  const { rejectionReason } = parsed.data;
  const { count } = await prisma.rentPayment.updateMany({
    where: { id: paymentId, status: 'UNDER_REVIEW' },
    data: { status: 'PENDING', rejectionReason, paidDate: null },
  });
  if (count === 0) {
    return NextResponse.json(
      { error: 'This payment was already actioned — refresh to see the latest state.' },
      { status: 409 },
    );
  }

  await createNotification(
    tenantId,
    'PAYMENT_REJECTED',
    'Payment proof rejected',
    `Your payment proof for ${propertyAddress} was rejected: ${rejectionReason}. Please re-upload.`,
    '/dashboard/tenant/payments',
  );
  runAfterResponse(
    () => sendPaymentRejectedEmail(tenantEmail, tenantName, amountStr, monthStr, rejectionReason),
    'payments/verify-reject-email',
  );
  return NextResponse.json({ ok: true, status: 'PENDING' });
}
