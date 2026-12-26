import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { enforceLimit, tenantLookupRateLimit } from '@/lib/ratelimit';
import { normalizeEmail } from '@/lib/emailAddress';
import { requireActiveSession } from '@/lib/authz';

export async function GET(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const landlord = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isVerified: true },
  });
  if (!landlord?.isVerified) {
    return NextResponse.json(
      { error: 'Please complete identity verification before inviting tenants.' },
      { status: 403 },
    );
  }

  const { allowed, message } = await enforceLimit(
    tenantLookupRateLimit,
    session.user.id,
    'Too many tenant lookups. Please wait before trying again.',
  );
  if (!allowed) {
    return NextResponse.json({ error: message }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const email = searchParams.get('email');

  if (!email) {
    return NextResponse.json(
      { error: 'Email query parameter is required' },
      { status: 400 },
    );
  }

  // Only return name and email — never password, IC number, or internal IDs
  const tenant = await prisma.user.findFirst({
    where: {
      email: normalizeEmail(email),
      role: 'TENANT',
      // Removed and suspended accounts cannot be invited, so don't reveal them.
      deletedAt: null,
      isSuspended: false,
    },
    select: {
      name: true,
      email: true,
    },
  });

  if (!tenant) {
    return NextResponse.json({ tenant: null }, { status: 404 });
  }

  return NextResponse.json({ tenant }, { status: 200 });
}
