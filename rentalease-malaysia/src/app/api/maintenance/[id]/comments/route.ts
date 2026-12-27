// POST /api/maintenance/[id]/comments
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, messageRateLimit } from '@/lib/ratelimit';
import { createNotification } from '@/lib/notifications';

const bodySchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(1500),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    messageRateLimit,
    session.user.id,
    'You are posting comments too quickly. Please wait a moment.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid comment' },
      { status: 400 },
    );
  }

  const { id: ticketId } = await params;
  const userId = session.user.id;

  const ticket = await prisma.maintenanceTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      title: true,
      tenancy: {
        select: {
          tenantId: true,
          authorizedSignatoryUserId: true,
          room: { select: { property: { select: { landlordId: true } } } },
        },
      },
    },
  });

  if (!ticket) {
    return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  }

  const isLandlord = ticket.tenancy.room.property.landlordId === userId;
  const isTenant =
    ticket.tenancy.tenantId === userId ||
    ticket.tenancy.authorizedSignatoryUserId === userId;

  if (!isLandlord && !isTenant) {
    return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  }

  const comment = await prisma.maintenanceComment.create({
    data: {
      ticketId: ticket.id,
      authorId: userId,
      body: parsed.data.body,
    },
    include: {
      author: { select: { id: true, name: true, role: true } },
    },
  });

  const recipientId = isLandlord
    ? ticket.tenancy.tenantId
    : ticket.tenancy.room.property.landlordId;
  const linkPath = isLandlord
    ? '/dashboard/tenant/maintenance'
    : '/dashboard/landlord/maintenance';

  await createNotification(
    recipientId,
    'MAINTENANCE_TICKET_UPDATED',
    `New comment on: ${ticket.title}`,
    parsed.data.body.slice(0, 140),
    linkPath,
  );

  return NextResponse.json(
    {
      comment: {
        id: comment.id,
        body: comment.body,
        createdAt: comment.createdAt.toISOString(),
        author: comment.author,
      },
    },
    { status: 201 },
  );
}
