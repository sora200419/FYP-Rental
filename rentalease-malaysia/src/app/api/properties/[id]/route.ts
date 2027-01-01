import { NextRequest, NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { parseJson } from '@/lib/apiHelpers';
import { prisma } from '@/lib/prisma';
import { getIp } from '@/lib/audit';
import { deletePropertyPhoto } from '@/lib/cloudinary';
import { createNotification } from '@/lib/notifications';
import {
  PROPERTY_LOCATION_FIELDS,
  getPropertyEditEffect,
  propertySchema,
} from '@/lib/propertySchema';

// PATCH /api/properties/[id]
// Landlord edits a listing. Rejected/revoked listings resubmit for admin review;
// verified ones re-enter review only when location changes. Location is locked
// while any room has an open tenancy because signed agreements name the address.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const parsed = await parseJson(req, propertySchema, 'Invalid input');
  if (!parsed.ok) return parsed.response;
  const data = parsed.data;

  const property = await prisma.property.findFirst({
    where: { id, landlordId: session.user.id },
    select: {
      address: true,
      city: true,
      state: true,
      postcode: true,
      isVerified: true,
      rejectedReason: true,
      _count: {
        select: {
          rooms: {
            where: {
              tenancies: { some: { status: { in: ['INVITED', 'PENDING', 'ACTIVE'] } } },
            },
          },
        },
      },
    },
  });
  if (!property) return NextResponse.json({ error: 'Property not found' }, { status: 404 });

  const locationChanged = PROPERTY_LOCATION_FIELDS.some((field) => data[field] !== property[field]);
  if (locationChanged && property._count.rooms > 0) {
    return NextResponse.json(
      { error: "The address can't be changed while a room has an active or pending tenancy." },
      { status: 409 },
    );
  }

  const { needsReview } = getPropertyEditEffect({
    isVerified: property.isVerified,
    rejectedReason: property.rejectedReason,
    locationChanged,
  });

  const updated = await prisma.property.update({
    where: { id },
    data: {
      ...data,
      description: data.description?.trim() || null,
      ...(needsReview ? { isVerified: false, rejectedReason: null } : {}),
    },
    select: { id: true, address: true, isVerified: true },
  });

  if (needsReview) {
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
    await Promise.allSettled(
      admins.map((admin) =>
        createNotification(
          admin.id,
          'PROPERTY_SUBMITTED',
          'Property resubmitted for review',
          `The listing at "${updated.address}" was updated and needs verification again.`,
          '/dashboard/admin/properties',
        ),
      ),
    );
  }

  return NextResponse.json({ property: updated, needsReview });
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
      SELECT id FROM "Property" WHERE id = ${id} FOR UPDATE
    `;
    if (locked.length === 0) return { kind: 'not_found' as const };

    const property = await tx.property.findFirst({
      where: { id, landlordId: session.user.id },
      include: {
        photos: { select: { publicId: true } },
        rooms: {
          include: {
            tenancies: {
              where: { status: { in: ['INVITED', 'PENDING', 'ACTIVE', 'EXPIRED', 'TERMINATED'] } },
              select: { id: true },
            },
          },
        },
      },
    });
    if (!property) return { kind: 'not_found' as const };

    if (property.rooms.some((r) => r.tenancies.length > 0)) {
      return { kind: 'has_tenancies' as const };
    }

    for (const room of property.rooms) {
      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          action: 'ROOM_DELETED',
          entityName: 'Room',
          entityId: room.id,
          previousData: JSON.parse(JSON.stringify(room)),
          ipAddress: ip,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: 'PROPERTY_DELETED',
        entityName: 'Property',
        entityId: id,
        previousData: JSON.parse(JSON.stringify(property)),
        ipAddress: ip,
      },
    });

    await tx.room.deleteMany({ where: { propertyId: id } });
    await tx.property.delete({ where: { id } });

    return {
      kind: 'deleted' as const,
      photoPublicIds: property.photos.map((p) => p.publicId),
    };
  });

  if (outcome.kind === 'not_found') {
    return NextResponse.json({ error: 'Property not found' }, { status: 404 });
  }
  if (outcome.kind === 'has_tenancies') {
    return NextResponse.json(
      { error: 'Cannot delete a property that has tenancy records. All tenancies must be fully settled first.' },
      { status: 409 },
    );
  }

  await Promise.allSettled(
    outcome.photoPublicIds.map((publicId) => deletePropertyPhoto(publicId)),
  );

  return NextResponse.json({ message: 'Property deleted' });
}
