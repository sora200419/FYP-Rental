import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendPasswordResetEmail } from '@/lib/email';
import {
  forgotPasswordIpRateLimit,
  forgotPasswordRateLimit,
  enforceLimit,
} from '@/lib/ratelimit';
import crypto from 'crypto';
import { z } from 'zod';
import { hashResetToken } from '@/lib/resetToken';
import { normalizeEmail } from '@/lib/emailAddress';
import { extractClientIp } from '@/lib/requestIp';

const bodySchema = z.object({
  email: z.string().trim().max(254, 'Email is too long').pipe(z.email('Invalid email address')),
});

export async function POST(req: Request) {
  const ip = extractClientIp(req.headers) ?? 'unknown';
  const ipLimit = await enforceLimit(
    forgotPasswordIpRateLimit,
    ip,
    'Too many reset requests. Please wait 15 minutes before trying again.',
  );
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: ipLimit.message }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Email is required' },
      { status: 400 },
    );
  }

  const normalisedEmail = normalizeEmail(parsed.data.email);

  const { allowed, message } = await enforceLimit(
    forgotPasswordRateLimit,
    normalisedEmail,
    'Too many reset requests. Please wait 15 minutes before trying again.',
  );
  if (!allowed) {
    return NextResponse.json({ error: message }, { status: 429 });
  }

  const user = await prisma.user.findUnique({ where: { email: normalisedEmail } });

  // Always return success to prevent email enumeration. Removed and suspended
  // accounts get no link either (they could not sign in with it).
  if (!user || user.deletedAt || user.isSuspended) {
    return NextResponse.json({ success: true });
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({
      where: { userId: user.id, usedAt: null },
    }),
    prisma.passwordResetToken.create({
      data: { token: tokenHash, userId: user.id, expiresAt },
    }),
  ]);

  const baseUrl = process.env.NEXTAUTH_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    console.error('[forgot-password] NEXTAUTH_URL is not configured; cannot send reset link.');
    return NextResponse.json({ success: true });
  }

  const resetUrl = `${baseUrl}/reset-password?token=${rawToken}`;
  after(async () => {
    await sendPasswordResetEmail(user.email, resetUrl).catch((err) =>
      console.error('[forgot-password] email send failed:', err),
    );
  });

  return NextResponse.json({ success: true });
}
