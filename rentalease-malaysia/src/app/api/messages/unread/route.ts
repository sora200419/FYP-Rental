import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';

// GET /api/messages/unread
// Returns the count of unread messages for the current user.
export async function GET() {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const count = await prisma.message.count({
    where: {
      receiverId: session.user.id,
      read: false,
    },
  });

  return NextResponse.json(
    { count },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
