import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import {
  canManageCorporateOccupants,
  linkedCorporateOccupantWhere,
} from '@/lib/corporate-tenancy-access';
import { maskMalaysianIc } from '@/lib/evidenceHash';

type ActorRole = 'LANDLORD' | 'TENANT' | 'ADMIN';

const ACTIVE_ROSTER_STATUSES = ['INVITED', 'PENDING', 'ACTIVE'];

const occupantSchema = z.object({
  name: z.string().trim().min(1, 'Occupant name is required').max(100),
  icNumber: z.string().trim().max(30).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  roleLabel: z.string().trim().max(100).optional().nullable(),
});

async function getManageableCorporateTenancy(
  tenancyId: string,
  actorId: string,
  actorRole: ActorRole,
) {
  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id: tenancyId,
      leasePartyType: 'CORPORATE',
      OR: [
        { room: { property: { landlordId: actorId } } },
        { authorizedSignatoryUserId: actorId },
      ],
    },
    select: {
      id: true,
      status: true,
      authorizedSignatoryUserId: true,
    },
  });

  if (!tenancy) return null;

  const canManage = canManageCorporateOccupants({
    actorRole,
    isAuthorizedSignatory: tenancy.authorizedSignatoryUserId === actorId,
  });

  return canManage ? tenancy : null;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const actorId = session.user.id;
  const actorRole = session.user.role as ActorRole;

  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      leasePartyType: 'CORPORATE',
      OR: [
        { room: { property: { landlordId: actorId } } },
        { authorizedSignatoryUserId: actorId },
        linkedCorporateOccupantWhere(actorId),
      ],
    },
    select: {
      id: true,
      authorizedSignatoryUserId: true,
    },
  });

  if (!tenancy) {
    return NextResponse.json(
      { error: 'Corporate tenancy not found' },
      { status: 404 },
    );
  }

  const canManage = canManageCorporateOccupants({
    actorRole,
    isAuthorizedSignatory: tenancy.authorizedSignatoryUserId === actorId,
  });

  const occupants = await prisma.corporateOccupant.findMany({
    where: { tenancyId: id },
    include: {
      linkedUser: {
        select: { id: true, name: true, email: true },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  const payload = canManage
    ? occupants
    : occupants.map((occupant) =>
        occupant.linkedUserId === actorId
          ? occupant
          : {
              ...occupant,
              icNumber: occupant.icNumber
                ? maskMalaysianIc(occupant.icNumber)
                : null,
            },
      );

  return NextResponse.json(payload);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const tenancy = await getManageableCorporateTenancy(
    id,
    session.user.id,
    session.user.role as ActorRole,
  );

  if (!tenancy) {
    return NextResponse.json(
      { error: 'Corporate tenancy not found' },
      { status: 404 },
    );
  }

  if (!ACTIVE_ROSTER_STATUSES.includes(tenancy.status)) {
    return NextResponse.json(
      { error: 'Occupant roster cannot be modified after the tenancy has ended.' },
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
    const occupant = await prisma.corporateOccupant.create({
      data: {
        tenancyId: id,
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

    return NextResponse.json(occupant, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? 'Invalid occupant details' },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: 'Failed to add corporate occupant' },
      { status: 500 },
    );
  }
}
