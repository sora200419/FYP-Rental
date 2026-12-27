// POST /api/verify-email
// Validates a one-time SHA-256-hashed email verification token and stamps User.emailVerifiedAt.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { emailVerificationIpRateLimit, enforceLimit } from '@/lib/ratelimit';
import { extractClientIp } from '@/lib/requestIp';
import { hashVerificationToken } from '@/lib/resetToken';

const bodySchema = z.object({
  token: z
    .string()
    .trim()
    .min(32, 'Invalid verification link')
    .max(256, 'Invalid verification link'),
});

const INVALID_LINK_MESSAGE = 'This verification link is invalid or has expired.';

export async function POST(req: Request) {
  const ip = extractClientIp(req.headers) ?? 'unknown';
  const limit = await enforceLimit(
    emailVerificationIpRateLimit,
    ip,
    'Too many verification attempts. Please wait 15 minutes before trying again.',
  );
  if (!limit.allowed) {
    return NextResponse.json({ error: limit.message }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: INVALID_LINK_MESSAGE }, { status: 400 });
  }

  const tokenHash = hashVerificationToken(parsed.data.token);
  const now = new Date();

  const record = await prisma.emailVerificationToken.findUnique({
    where: { token: tokenHash },
    include: {
      user: { select: { deletedAt: true, isSuspended: true, emailVerifiedAt: true } },
    },
  });

  if (
    !record ||
    record.usedAt ||
    record.expiresAt < now ||
    record.user.deletedAt ||
    record.user.isSuspended
  ) {
    return NextResponse.json({ error: INVALID_LINK_MESSAGE }, { status: 400 });
  }

  const claimed = await prisma
    .$transaction(async (tx) => {
      const claim = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claim.count !== 1) return false;

      const updatedUser = await tx.user.updateMany({
        where: { id: record.userId, deletedAt: null, isSuspended: false },
        data: { emailVerifiedAt: record.user.emailVerifiedAt ?? now },
      });
      if (updatedUser.count !== 1) {
        throw new Error('USER_INACTIVE');
      }

      await tx.emailVerificationToken.deleteMany({
        where: { userId: record.userId, usedAt: null },
      });
      return true;
    })
    .catch((err: unknown) => {
      if (err instanceof Error && err.message === 'USER_INACTIVE') return false;
      throw err;
    });

  if (!claimed) {
    return NextResponse.json({ error: INVALID_LINK_MESSAGE }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
