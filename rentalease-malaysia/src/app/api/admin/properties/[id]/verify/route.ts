import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { logAudit, getIp } from '@/lib/audit';
import { requireActiveSession } from '@/lib/authz';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['ADMIN']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const property = await prisma.property.findUnique({
    where: { id },
    select: {
      id: true,
      address: true,
      landlordId: true,
      isVerified: true,
      landlord: { select: { deletedAt: true, isSuspended: true } },
    },
  });

  if (!property)
    return NextResponse.json({ error: 'Property not found' }, { status: 404 });
  if (property.landlord.deletedAt)
    return NextResponse.json({ error: 'Cannot verify a property for a deleted landlord' }, { status: 409 });
  if (property.landlord.isSuspended)
    return NextResponse.json({ error: 'Cannot verify a property for a suspended landlord' }, { status: 409 });
  if (property.isVerified)
    return NextResponse.json({ error: 'Property is already verified' }, { status: 409 });

  await prisma.property.update({
    where: { id },
    data: { isVerified: true, rejectedReason: null },
  });

  await logAudit({
    actorId: session.user.id,
    action: 'PROPERTY_VERIFIED',
    entityName: 'Property',
    entityId: id,
    previousData: {
      id: property.id,
      isVerified: property.isVerified,
      landlordId: property.landlordId,
    },
    ipAddress: getIp(request),
  });

  await createNotification(
    property.landlordId,
    'PROPERTY_VERIFICATION_APPROVED',
    'Property listing approved',
    `Your property at "${property.address}" has been verified and is now live on RentalEase.`,
    '/dashboard/landlord/properties',
  );

  return NextResponse.json({ message: 'Property verified successfully' });
}
