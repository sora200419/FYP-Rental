import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { sendWelcomeEmail } from '@/lib/email';
import { z } from 'zod';
import { passwordSchema } from '@/lib/passwordPolicy';
import { registerRateLimit, enforceLimit } from '@/lib/ratelimit';
import { getIp } from '@/lib/audit';
import { isValidMalaysianIc, normalizeMalaysianIc } from '@/lib/icRedaction';

const fieldsSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name must be 100 characters or fewer'),
  // Stored lower-cased: login and password reset look accounts up by the
  // normalised address, so a mixed-case registration could never sign in.
  email: z.string().trim().toLowerCase().max(254, 'Email is too long').pipe(z.email('Invalid email address')),
  password: passwordSchema,
  role: z.enum(['LANDLORD', 'TENANT']),
  phone: z.string().trim().max(30, 'Phone number must be 30 characters or fewer').optional().default(''),
  icNumber: z
    .string()
    .trim()
    .min(1, 'IC number is required')
    .refine(isValidMalaysianIc, 'Enter a valid 12-digit Malaysian IC number (e.g. 900101-14-5678)'),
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
    };

    const validated = fieldsSchema.parse(raw);
    const icNumber = normalizeMalaysianIc(validated.icNumber);

    const existingEmail = await prisma.user.findUnique({
      where: { email: validated.email },
      select: { id: true },
    });
    if (existingEmail) {
      return NextResponse.json(
        { error: 'An account with this email already exists' },
        { status: 409 },
      );
    }

    const existingIc = await prisma.user.findUnique({
      where: { icNumber },
      select: { id: true },
    });
    if (existingIc) {
      return NextResponse.json(
        { error: 'An account with this IC number already exists' },
        { status: 409 },
      );
    }

    const hashedPassword = await bcrypt.hash(validated.password, 12);

    const user = await prisma.user.create({
      data: {
        name: validated.name,
        email: validated.email,
        password: hashedPassword,
        role: validated.role as 'LANDLORD' | 'TENANT',
        phone: validated.phone,
        icNumber,
      },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    });

    sendWelcomeEmail(validated.email, validated.name, validated.role as 'LANDLORD' | 'TENANT').catch(console.error);

    return NextResponse.json(
      { message: 'Account created successfully', user },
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
      return NextResponse.json(
        { error: 'An account with this email or IC number already exists' },
        { status: 409 },
      );
    }
    console.error('Registration error:', error);
    return NextResponse.json(
      { error: 'An error occurred while creating the account' },
      { status: 500 },
    );
  }
}
