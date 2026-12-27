import crypto from 'crypto';
import { after, NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { sendEmailVerificationEmail, sendWelcomeEmail } from '@/lib/email';
import { z } from 'zod';
import { passwordSchema } from '@/lib/passwordPolicy';
import { registerRateLimit, enforceLimit } from '@/lib/ratelimit';
import { getIp } from '@/lib/audit';
import { isValidMalaysianIc, normalizeMalaysianIc } from '@/lib/icRedaction';
import { hashVerificationToken } from '@/lib/resetToken';

const UNIFIED_CONFLICT_ERROR =
  'Unable to create account with the provided details. If you already have an account, please sign in or reset your password.';
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

const fieldsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be 100 characters or fewer'),
  // Stored lower-cased: login and password reset look accounts up by the
  // normalised address, so a mixed-case registration could never sign in.
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, 'Email is too long')
    .pipe(z.email('Invalid email address')),
  password: passwordSchema,
  role: z.enum(['LANDLORD', 'TENANT']),
  phone: z.string().trim().max(30, 'Phone number must be 30 characters or fewer').optional().default(''),
  icNumber: z
    .string()
    .trim()
    .min(1, 'IC number is required')
    .refine(isValidMalaysianIc, 'Enter a valid 12-digit Malaysian IC number (e.g. 900101-14-5678)'),
  acceptedTerms: z.literal('true', {
    message: 'You must agree to the Terms of Service and Privacy Policy',
  }),
});

export async function POST(request: NextRequest) {
  const ip = getIp(request) ?? 'unknown';
  const { allowed, message } = await enforceLimit(
    registerRateLimit,
    ip,
    'Too many registration attempts. Please try again in an hour.',
  );
  if (!allowed) {
    return NextResponse.json({ error: message }, { status: 429 });
  }

  try {
    const formData = await request.formData();

    const raw = {
      name: String(formData.get('name') ?? ''),
      email: String(formData.get('email') ?? ''),
      password: String(formData.get('password') ?? ''),
      role: String(formData.get('role') ?? ''),
      phone: String(formData.get('phone') ?? ''),
      icNumber: String(formData.get('icNumber') ?? ''),
      acceptedTerms: String(formData.get('acceptedTerms') ?? ''),
    };

    const validated = fieldsSchema.parse(raw);
    const icNumber = normalizeMalaysianIc(validated.icNumber);

    // Single lookup + unified error prevents enumerating whether an email or IC exists.
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: validated.email }, { icNumber }] },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json({ error: UNIFIED_CONFLICT_ERROR }, { status: 409 });
    }

    const hashedPassword = await bcrypt.hash(validated.password, 12);
    const now = new Date();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashVerificationToken(rawToken);
    const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: validated.name,
          email: validated.email,
          password: hashedPassword,
          role: validated.role as 'LANDLORD' | 'TENANT',
          phone: validated.phone,
          icNumber,
          termsAcceptedAt: now,
          privacyAcceptedAt: now,
        },
        select: { id: true, name: true, email: true, role: true, createdAt: true },
      });

      await tx.emailVerificationToken.create({
        data: {
          token: tokenHash,
          userId: created.id,
          expiresAt,
        },
      });

      return created;
    });

    const baseUrl = process.env.NEXTAUTH_URL?.trim().replace(/\/+$/, '');
    const verifyUrl = baseUrl ? `${baseUrl}/verify-email?token=${rawToken}` : null;
    const role = user.role as 'LANDLORD' | 'TENANT';

    after(async () => {
      if (verifyUrl) {
        await sendEmailVerificationEmail(user.email, user.name, verifyUrl, role).catch((err) =>
          console.error('[register] verification email send failed:', err),
        );
      } else {
        console.error('[register] NEXTAUTH_URL is not configured; falling back to welcome email.');
        await sendWelcomeEmail(user.email, user.name, role).catch((err) =>
          console.error('[register] welcome email send failed:', err),
        );
      }
    });

    return NextResponse.json(
      {
        message: 'Account created successfully. Please check your email to verify your address.',
        emailVerificationRequired: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
        user,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0].message },
        { status: 400 },
      );
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2002'
    ) {
      return NextResponse.json({ error: UNIFIED_CONFLICT_ERROR }, { status: 409 });
    }
    console.error('Registration error:', error);
    return NextResponse.json(
      { error: 'An error occurred while creating the account' },
      { status: 500 },
    );
  }
}
