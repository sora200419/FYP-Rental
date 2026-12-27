// POST /api/profile/change-password
// In-app password change for authenticated users; revokes existing JWTs via passwordChangedAt.
import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, passwordChangeRateLimit } from '@/lib/ratelimit';
import { passwordSchema } from '@/lib/passwordPolicy';
import { getIp, logAudit } from '@/lib/audit';

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New passwords do not match.',
    path: ['confirmPassword'],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must be different from your current password.',
    path: ['newPassword'],
  });

export async function POST(request: NextRequest) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    passwordChangeRateLimit,
    session.user.id,
    'Too many password change attempts. Please wait 15 minutes before trying again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid input' },
      { status: 400 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      password: true,
      passwordChangedAt: true,
    },
  });

  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  const matches = await bcrypt.compare(parsed.data.currentPassword, user.password);
  if (!matches) {
    return NextResponse.json(
      { error: 'Current password is incorrect.' },
      { status: 400 },
    );
  }

  const newPasswordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  const changedAt = new Date();

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: newPasswordHash,
      passwordChangedAt: changedAt,
    },
  });

  await logAudit({
    actorId: user.id,
    action: 'PASSWORD_CHANGED',
    entityName: 'User',
    entityId: user.id,
    previousData: {
      passwordChangedAt: user.passwordChangedAt?.toISOString() ?? null,
    },
    ipAddress: getIp(request),
  }).catch(() => null);

  return NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
