// POST /api/verify-email/resend
// Sends a fresh 24-hour email verification link for either the signed-in user
// or an email address submitted anonymously (without account enumeration).
import crypto from 'crypto';
import { after, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendEmailVerificationEmail } from '@/lib/email';
import {
  emailVerificationIpRateLimit,
  emailVerificationResendRateLimit,
  enforceLimit,
} from '@/lib/ratelimit';
import { extractClientIp } from '@/lib/requestIp';
import { normalizeEmail } from '@/lib/emailAddress';
import { hashVerificationToken } from '@/lib/resetToken';

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const bodySchema = z.object({
  email: z.string().trim().max(254, 'Email is too long').pipe(z.email('Invalid email address')),
});

export async function POST(req: Request) {
  const ip = extractClientIp(req.headers) ?? 'unknown';
  const ipLimit = await enforceLimit(
    emailVerificationIpRateLimit,
    ip,
    'Too many verification email requests. Please wait 15 minutes before trying again.',
  );
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: ipLimit.message }, { status: 429 });
  }

  const session = await getServerSession(authOptions);
  const authenticatedUserId =
    session?.user?.id && !session.user.isSuspended ? session.user.id : null;

  let limitKey: string;
  let user: {
    id: string;
    name: string;
    email: string;
    role: string;
    deletedAt: Date | null;
    isSuspended: boolean;
    emailVerifiedAt: Date | null;
  } | null = null;

  if (authenticatedUserId) {
    limitKey = `user:${authenticatedUserId}`;
    const rate = await enforceLimit(
      emailVerificationResendRateLimit,
      limitKey,
      'Please wait before requesting another verification email.',
    );
    if (!rate.allowed) {
      return NextResponse.json({ error: rate.message }, { status: 429 });
    }

    user = await prisma.user.findUnique({
      where: { id: authenticatedUserId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        deletedAt: true,
        isSuspended: true,
        emailVerifiedAt: true,
      },
    });

    if (user?.emailVerifiedAt) {
      return NextResponse.json({ success: true, alreadyVerified: true });
    }
  } else {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Email is required' },
        { status: 400 },
      );
    }

    const normalisedEmail = normalizeEmail(parsed.data.email);
    limitKey = `email:${normalisedEmail}`;
    const rate = await enforceLimit(
      emailVerificationResendRateLimit,
      limitKey,
      'Please wait before requesting another verification email.',
    );
    if (!rate.allowed) {
      return NextResponse.json({ error: rate.message }, { status: 429 });
    }

    user = await prisma.user.findUnique({
      where: { email: normalisedEmail },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        deletedAt: true,
        isSuspended: true,
        emailVerifiedAt: true,
      },
    });
  }

  // Always return generic success to prevent email enumeration.
  if (!user || user.deletedAt || user.isSuspended || user.emailVerifiedAt) {
    return NextResponse.json({ success: true });
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashVerificationToken(rawToken);
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

  await prisma.$transaction([
    prisma.emailVerificationToken.deleteMany({
      where: { userId: user.id, usedAt: null },
    }),
    prisma.emailVerificationToken.create({
      data: {
        token: tokenHash,
        userId: user.id,
        expiresAt,
      },
    }),
  ]);

  const baseUrl = process.env.NEXTAUTH_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    console.error('[verify-email/resend] NEXTAUTH_URL is not configured; cannot send email.');
    return NextResponse.json({ success: true });
  }

  const role: 'LANDLORD' | 'TENANT' = user.role === 'LANDLORD' ? 'LANDLORD' : 'TENANT';
  const verifyUrl = `${baseUrl}/verify-email?token=${rawToken}`;
  const targetEmail = user.email;
  const targetName = user.name;

  after(async () => {
    await sendEmailVerificationEmail(targetEmail, targetName, verifyUrl, role).catch((err) =>
      console.error('[verify-email/resend] email send failed:', err),
    );
  });

  return NextResponse.json({ success: true });
}
