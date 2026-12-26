// src/app/api/unread-counts/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';

export async function GET() {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const userId = session.user.id;
  const isAdmin = session.user.role === 'ADMIN';

  const [messageCount, notificationCount] = await Promise.all([
    isAdmin
      ? Promise.resolve(0)
      : // Messages where this user is the receiver and message is unread.
        // Uses the `read` Boolean field on the Message model (not readAt).
        prisma.message.count({
          where: {
            receiverId: userId,
            read: false,
          },
        }),
    prisma.notification.count({
      where: {
        userId,
        readAt: null,
      },
    }),
  ]);

  return NextResponse.json(
    { messageCount, notificationCount },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
