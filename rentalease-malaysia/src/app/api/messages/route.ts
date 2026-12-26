import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, messageRateLimit } from '@/lib/ratelimit';

const DEFAULT_PAGE_LIMIT = 100;
const MAX_PAGE_LIMIT = 200;

export async function GET(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const tenancyId = request.nextUrl.searchParams.get('tenancyId');
  if (!tenancyId) {
    return NextResponse.json(
      { error: 'tenancyId is required' },
      { status: 400 },
    );
  }

  const rawLimit = Number(request.nextUrl.searchParams.get('limit'));
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(MAX_PAGE_LIMIT, Math.floor(rawLimit))
      : DEFAULT_PAGE_LIMIT;
  const before = request.nextUrl.searchParams.get('before');

  // Landlord ownership goes through room → property → landlordId
  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id: tenancyId,
      OR: [
        { tenantId: session.user.id },
        { room: { property: { landlordId: session.user.id } } },
      ],
    },
    select: { id: true },
  });

  if (!tenancy) {
    return NextResponse.json(
      { error: 'Tenancy not found or access denied' },
      { status: 404 },
    );
  }

  if (before) {
    const cursorRow = await prisma.message.findFirst({
      where: { id: before, tenancyId },
      select: { id: true },
    });
    if (!cursorRow) {
      return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 });
    }
  }

  const rows = await prisma.message.findMany({
    where: { tenancyId },
    include: {
      sender: { select: { id: true, name: true, role: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const messages = page.reverse();
  const nextBefore = hasMore ? messages[0].id : null;

  return NextResponse.json(
    { messages, hasMore, nextBefore },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

const markReadSchema = z.object({
  tenancyId: z.string().min(1),
});

export async function PATCH(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  }

  const { tenancyId } = parsed.data;
  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id: tenancyId,
      OR: [
        { tenantId: session.user.id },
        { room: { property: { landlordId: session.user.id } } },
      ],
    },
    select: { id: true },
  });

  if (!tenancy) {
    return NextResponse.json(
      { error: 'Tenancy not found or access denied' },
      { status: 404 },
    );
  }

  const result = await prisma.message.updateMany({
    where: { tenancyId, receiverId: session.user.id, read: false },
    data: { read: true },
  });

  return NextResponse.json({ ok: true, updated: result.count });
}

const sendSchema = z.object({
  tenancyId: z.string().min(1),
  content: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

export async function POST(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    messageRateLimit,
    session.user.id,
    'You are sending messages too quickly. Please wait a moment.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  }

  try {
    const { tenancyId, content } = parsed.data;

    // The landlordId lives at tenancy.room.property.landlordId
    const tenancy = await prisma.tenancy.findFirst({
      where: {
        id: tenancyId,
        OR: [
          { tenantId: session.user.id },
          { room: { property: { landlordId: session.user.id } } },
        ],
      },
      include: {
        room: {
          include: {
            property: { select: { landlordId: true } },
          },
        },
      },
    });

    if (!tenancy) {
      return NextResponse.json(
        { error: 'Tenancy not found or access denied' },
        { status: 404 },
      );
    }

    const landlordId = tenancy.room.property.landlordId;
    const receiverId =
      session.user.id === tenancy.tenantId ? landlordId : tenancy.tenantId;

    const message = await prisma.message.create({
      data: {
        tenancyId,
        senderId: session.user.id,
        receiverId,
        content,
        read: false,
      },
      include: {
        sender: { select: { id: true, name: true, role: true } },
      },
    });

    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    console.error('Send message error:', error);
    return NextResponse.json(
      { error: 'Failed to send message' },
      { status: 500 },
    );
  }
}
