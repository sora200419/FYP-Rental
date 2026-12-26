import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { canManageCorporateOccupants } from '@/lib/corporate-tenancy-access';

type ActorRole = 'LANDLORD' | 'TENANT' | 'ADMIN';

const ACTIVE_ROSTER_STATUSES = ['INVITED', 'PENDING', 'ACTIVE'];

const occupantSchema = z.object({
  mode: z.enum(['EDIT', 'REPLACE']).default('EDIT'),
  name: z.string().trim().min(1, 'Occupant name is required').max(100),
  icNumber: z.string().trim().max(30).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  roleLabel: z.string().trim().max(100).optional().nullable(),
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
      linkedUser: {
        select: { id: true, name: true, email: true },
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

export async function PATCH(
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
      { error: 'Removed or replaced occupants cannot be modified.' },
      { status: 409 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    const body = occupantSchema.parse(rawBody);

    if (body.mode === 'REPLACE') {
      const created = await prisma.$transaction(async (tx) => {
        const markResult = await tx.corporateOccupant.updateMany({
          where: {
            id: occupantId,
            tenancyId: id,
            status: { in: ['UNLINKED', 'LINKED'] },
          },
          data: {
            status: 'REPLACED',
            linkedUserId: null,
          },
        });
        if (markResult.count === 0) return null;

        return tx.corporateOccupant.create({
          data: {
            tenancyId: id,
            name: body.name,
            icNumber: body.icNumber || null,
            phone: body.phone || null,
            roleLabel: body.roleLabel || null,
            status: 'UNLINKED',
          },
          include: {
            linkedUser: {
              select: { id: true, name: true, email: true },
            },
          },
        });
      });

      if (!created) {
        return NextResponse.json(
          { error: 'Occupant status changed. Please refresh and try again.' },
          { status: 409 },
        );
      }

      return NextResponse.json({
        occupant: created,
        replacedOccupantId: occupantId,
      });
    }

    const updated = await prisma.corporateOccupant.update({
      where: { id: occupantId },
      data: {
        name: body.name,
        icNumber: body.icNumber || null,
        phone: body.phone || null,
        roleLabel: body.roleLabel || null,
      },
      include: {
        linkedUser: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? 'Invalid occupant details' },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: 'Failed to update corporate occupant' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: NextRequest,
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
      { error: 'Occupant has already been removed or replaced.' },
      { status: 409 },
    );
  }

  const removed = await prisma.corporateOccupant.update({
    where: { id: occupantId },
    data: {
      status: 'REMOVED',
      linkedUserId: null,
    },
    include: {
      linkedUser: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  return NextResponse.json(removed);
}
