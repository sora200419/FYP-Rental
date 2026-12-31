import { NextRequest, NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { parseJson } from '@/lib/apiHelpers';
import { prisma } from '@/lib/prisma';
import { getIp } from '@/lib/audit';
import { z } from 'zod';

const roomSchema = z.object({
  label: z.string().min(1, 'Label is required').optional(),
  roomType: z.enum(['MASTER', 'MEDIUM', 'SMALL', 'STUDIO', 'ENTIRE_UNIT']).optional(),
  bathroomType: z.enum(['ATTACHED', 'SHARED']).optional(),
  bathrooms: z.coerce.number().int().min(1).optional(),
  rentAmount: z.coerce.number().positive('Rent amount must be greater than 0').optional(),
  sizeSqFt: z.coerce.number().int().positive().nullable().optional(),
  floorLevel: z.coerce.number().int().nullable().optional(),
  furnishing: z.enum(['FULLY_FURNISHED', 'PARTIALLY_FURNISHED', 'UNFURNISHED']).optional(),
  maxOccupants: z.coerce.number().int().min(1).optional(),
  wifiIncluded: z.boolean().optional(),
  waterIncluded: z.boolean().optional(),
  electricIncluded: z.boolean().optional(),
  genderPreference: z.enum(['ANY', 'MALE_ONLY', 'FEMALE_ONLY']).optional(),
  notes: z.string().nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const room = await prisma.room.findFirst({
    where: { id, property: { landlordId: auth.session.user.id } },
    select: { id: true },
  });
  if (!room) return NextResponse.json({ error: 'Room not found' }, { status: 404 });

  const parsed = await parseJson(request, roomSchema, 'Invalid JSON');
  if (!parsed.ok) return parsed.response;

  const updated = await prisma.room.update({ where: { id }, data: parsed.data });
  return NextResponse.json({ room: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const ip = getIp(req);

  const outcome = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Room" WHERE id = ${id} FOR UPDATE
    `;
    if (locked.length === 0) return { kind: 'not_found' as const };

    const room = await tx.room.findFirst({
      where: { id, property: { landlordId: session.user.id } },
      include: { tenancies: { select: { status: true } } },
    });
    if (!room) return { kind: 'not_found' as const };

    if (room.tenancies.length > 0) {
      const hasOpen = room.tenancies.some((t) =>
        ['INVITED', 'PENDING', 'ACTIVE'].includes(t.status),
      );
      return { kind: 'has_tenancies' as const, hasOpen };
    }

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: 'ROOM_DELETED',
        entityName: 'Room',
        entityId: id,
        previousData: JSON.parse(JSON.stringify(room)),
        ipAddress: ip,
      },
    });
    await tx.room.delete({ where: { id } });
    return { kind: 'deleted' as const };
  });

  if (outcome.kind === 'not_found') {
    return NextResponse.json({ error: 'Room not found' }, { status: 404 });
  }
  if (outcome.kind === 'has_tenancies') {
    return NextResponse.json(
      {
        error: outcome.hasOpen
          ? 'Cannot delete a room with an active or pending tenancy.'
          : 'This room has past tenancies on record, so it cannot be deleted.',
      },
      { status: 409 },
    );
  }

  return NextResponse.json({ message: 'Room deleted' });
}
