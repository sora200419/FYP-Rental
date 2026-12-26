// POST /api/tenancies/[id]/terminate
// Serve a formal notice to terminate an ACTIVE tenancy. Restricted to landlords;
// always uses the server timestamp so past-due or today-due rent cannot be waived.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { syncRoomAvailability } from '@/lib/roomAvailability';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';
import { startOfNextMalaysiaDayUtcDate } from '@/lib/malaysiaTime';

const terminateSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, 'Please provide a reason (at least 10 characters)')
    .max(2000, 'Reason must be at most 2000 characters'),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      status: 'ACTIVE',
      room: { property: { landlordId: session.user.id } },
    },
    select: {
      id: true,
      tenantId: true,
      roomId: true,
    },
  });

  if (!tenancy) {
    return NextResponse.json(
      { error: 'Active tenancy not found or already terminated' },
      { status: 404 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = terminateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const at = new Date();
  const waiveAfter = startOfNextMalaysiaDayUtcDate(at);

  const terminated = await prisma.$transaction(async (tx) => {
    const res = await tx.tenancy.updateMany({
      where: { id, status: 'ACTIVE' },
      data: {
        status: 'TERMINATED',
        terminatedAt: at,
        terminatedReason: parsed.data.reason,
      },
    });
    if (res.count === 0) return false;

    await tx.rentPayment.updateMany({
      where: {
        tenancyId: id,
        status: 'PENDING',
        dueDate: { gte: waiveAfter },
      },
      data: {
        status: 'WAIVED',
        notes:
          'Automatically waived because the tenancy was terminated before this rent due date.',
      },
    });
    // Only frees the room if nothing else (e.g. a pending renewal) holds it.
    await syncRoomAvailability(tx, tenancy.roomId);
    return true;
  });

  if (!terminated) {
    return NextResponse.json(
      { error: 'Tenancy is no longer active.' },
      { status: 409 },
    );
  }

  await createNotification(
    tenancy.tenantId,
    'MUTUAL_TERMINATION_RESPONDED',
    'Landlord has served notice to quit',
    `Your landlord has served a formal notice to terminate the tenancy. Reason: ${parsed.data.reason}`,
    tenantTenancyHref(id),
  );

  return NextResponse.json({ message: 'Tenancy terminated' });
}
