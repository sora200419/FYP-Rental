import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, tenantLookupRateLimit } from '@/lib/ratelimit';
import { canManageCorporateOccupants } from '@/lib/corporate-tenancy-access';

type ActorRole = 'LANDLORD' | 'TENANT' | 'ADMIN';

const ACTIVE_ROSTER_STATUSES = ['INVITED', 'PENDING', 'ACTIVE'];

const bodySchema = z.object({
  email: z.string().trim().email('A valid tenant email is required'),
});

async function getManageableOccupant(
  tenancyId: string,
  occupantId: string,
  actorId: string,
  actorRole: ActorRole,
) {
  const occupant = await prisma.corporateOccupant.findFirst({
    where: {
      id: occupantId,
      tenancy: {
        id: tenancyId,
        leasePartyType: 'CORPORATE',
        OR: [
          { room: { property: { landlordId: actorId } } },
          { authorizedSignatoryUserId: actorId },
        ],
      },
    },
    include: {
      tenancy: {
        select: {
          status: true,
          authorizedSignatoryUserId: true,
        },
      },
    },
  });

  if (!occupant) return null;

  const canManage = canManageCorporateOccupants({
    actorRole,
    isAuthorizedSignatory: occupant.tenancy.authorizedSignatoryUserId === actorId,
  });

  return canManage ? occupant : null;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; occupantId: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id, occupantId } = await params;
  const occupant = await getManageableOccupant(
    id,
    occupantId,
    session.user.id,
    session.user.role as ActorRole,
  );

  if (!occupant) {
    return NextResponse.json(
      { error: 'Corporate occupant not found' },
      { status: 404 },
    );
  }

  if (!ACTIVE_ROSTER_STATUSES.includes(occupant.tenancy.status)) {
    return NextResponse.json(
      { error: 'Occupant roster cannot be modified after the tenancy has ended.' },
      { status: 409 },
    );
  }

  if (occupant.status === 'REMOVED' || occupant.status === 'REPLACED') {
    return NextResponse.json(
      { error: 'Removed or replaced occupants cannot be linked.' },
      { status: 409 },
    );
  }

  const rate = await enforceLimit(
    tenantLookupRateLimit,
    session.user.id,
    'Too many lookup attempts. Please try again later.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    const { email } = bodySchema.parse(rawBody);
    const linkedUser = await prisma.user.findFirst({
      where: {
        email: email.toLowerCase(),
        role: 'TENANT',
        deletedAt: null,
        isSuspended: false,
      },
      select: { id: true, name: true, email: true },
    });

    if (!linkedUser) {
      return NextResponse.json(
        { error: 'No active tenant account found with that email address' },
        { status: 404 },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Tenancy" WHERE id = ${id} FOR UPDATE
      `;

      const currentOccupant = await tx.corporateOccupant.findFirst({
        where: { id: occupantId, tenancyId: id },
        select: { status: true },
      });
      if (!currentOccupant || currentOccupant.status === 'REMOVED' || currentOccupant.status === 'REPLACED') {
        return { kind: 'unavailable' as const };
      }

      const duplicate = await tx.corporateOccupant.findFirst({
        where: {
          tenancyId: id,
          id: { not: occupantId },
          linkedUserId: linkedUser.id,
          status: { in: ['UNLINKED', 'LINKED'] },
        },
        select: { id: true },
      });

      if (duplicate) {
        return { kind: 'duplicate' as const };
      }

      const updated = await tx.corporateOccupant.update({
        where: { id: occupantId },
        data: {
          linkedUserId: linkedUser.id,
          status: 'LINKED',
        },
        include: {
          linkedUser: {
            select: { id: true, name: true, email: true },
          },
        },
      });

      return { kind: 'ok' as const, updated };
    });

    if (result.kind === 'unavailable') {
      return NextResponse.json(
        { error: 'Occupant can no longer be linked.' },
        { status: 409 },
      );
    }
    if (result.kind === 'duplicate') {
      return NextResponse.json(
        { error: 'That tenant account is already linked to another active occupant in this tenancy.' },
        { status: 409 },
      );
    }

    return NextResponse.json(result.updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? 'Invalid email' },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: 'Failed to link corporate occupant' },
      { status: 500 },
    );
  }
}
