import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { resetPasswordRateLimit, enforceLimit } from '@/lib/ratelimit';
import { getIp } from '@/lib/audit';
import { passwordSchema } from '@/lib/passwordPolicy';
import { hashResetToken } from '@/lib/resetToken';

const bodySchema = z.object({
  token: z
    .string()
    .min(32, 'Invalid reset link')
    .max(256, 'Invalid reset link'),
  password: passwordSchema,
});

export async function POST(req: Request) {
  // Defense-in-depth rate limit. Tokens are 2^256 random, so brute-forcing the
  // token is already infeasible — this caps the attempt rate anyway so we don't
  // burn CPU on bcrypt.hash() under a flood.
  const ip = getIp(req) ?? 'unknown';
  const { allowed, message } = await enforceLimit(
    resetPasswordRateLimit,
    ip,
    'Too many reset attempts. Please wait 15 minutes before trying again.',
  );
  if (!allowed) {
    return NextResponse.json({ error: message }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request' },
      { status: 400 },
    );
  }
  const { token, password } = parsed.data;

  // The DB stores sha256(rawToken), not the raw token. Hash the incoming
  // value and look it up by hash. See forgot-password/route.ts for rationale.
  const tokenHash = hashResetToken(token);
  const record = await prisma.passwordResetToken.findUnique({
    where: { token: tokenHash },
    include: { user: { select: { deletedAt: true, isSuspended: true } } },
  });

  if (
    !record ||
    record.usedAt ||
    record.expiresAt < new Date() ||
    record.user.deletedAt ||
    record.user.isSuspended
  ) {
    return NextResponse.json(
      { error: 'This reset link is invalid or has expired' },
      { status: 400 },
    );
  }

  const hashed = await bcrypt.hash(password, 12);
  const now = new Date();

  // Claim the token and change the password in one transaction. Guarding on
  // deletedAt/isSuspended prevents resetting an account suspended or removed
  // between the check above and the write.
  const claimed = await prisma.$transaction(async (tx) => {
    const claim = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claim.count !== 1) return false;

    const updatedUser = await tx.user.updateMany({
      where: { id: record.userId, deletedAt: null, isSuspended: false },
      data: { password: hashed, passwordChangedAt: now },
    });
    if (updatedUser.count !== 1) {
      throw new Error('USER_INACTIVE');
    }
    await tx.passwordResetToken.deleteMany({
      where: { userId: record.userId, usedAt: null },
    });
    return true;
  }).catch((err: unknown) => {
    if (err instanceof Error && err.message === 'USER_INACTIVE') return false;
    throw err;
  });

  if (!claimed) {
    return NextResponse.json(
      { error: 'This reset link is invalid or has expired' },
      { status: 400 },
    );
  }

  return NextResponse.json({ success: true });
}
