// src/app/api/notifications/route.ts
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';

export async function GET(request: Request) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { searchParams } = new URL(request.url);

  // Clamp limit to a safe integer range (default 20, max 50).
  const rawLimit = Number(searchParams.get('limit'));
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.max(1, Math.min(Math.floor(rawLimit), 50))
      : 20;
  const cursor = searchParams.get('cursor');

  if (cursor) {
    const cursorRow = await prisma.notification.findFirst({
      where: { id: cursor, userId: session.user.id },
      select: { id: true },
    });
    if (!cursorRow) {
      return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 });
    }
  }

  let rows;
  try {
    rows = await prisma.notification.findMany({
      where: { userId: session.user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor && {
        cursor: { id: cursor },
        skip: 1, // skip the cursor row itself — we already returned it last page
      }),
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2025'
    ) {
      return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 });
    }
    throw err;
  }

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1].id : null;

  return NextResponse.json(
    { items, nextCursor },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
