// DELETE /api/tenancies/[id]/withdraw
// Tenant withdraws from a PENDING tenancy (accepted the invite but has not yet
// signed the agreement). The INVITED → DECLINE path is handled by /respond.
//
// Not allowed once the deposit has been submitted or the agreement signed
// (getUnstartedTenancyCancellationBlocker).
//
// Effects:
//   - Deletes the tenancy (cascades to Agreement, Message, CoTenant, etc.)
//   - Recomputes room availability
//   - Notifies the landlord
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import {
  deleteUnstartedTenancy,
  TenancyCancellationBlockedError,
  TenancyNotFoundError,
} from '@/lib/tenancyCancellation';
import { getUnstartedTenancyCancellationBlocker } from '@/lib/tenancyLifecycle';
import { createNotification } from '@/lib/notifications';
import { getIp } from '@/lib/audit';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      status: 'PENDING',
      OR: [
        { tenantId: session.user.id },
        { authorizedSignatoryUserId: session.user.id },
      ],
    },
    select: {
      id: true,
      roomId: true,
      status: true,
      leasePartyType: true,
      authorizedSignatoryUserId: true,
      depositAmount: true,
      depositStatus: true,
      agreement: { select: { status: true } },
      room: {
        select: {
          propertyId: true,
          property: { select: { landlordId: true, address: true, city: true } },
        },
      },
      tenant: { select: { name: true } },
    },
  });

  if (!tenancy)
    return NextResponse.json(
      { error: 'Tenancy not found or cannot be withdrawn (must be in PENDING status)' },
      { status: 404 },
    );

  if (
    tenancy.leasePartyType === 'CORPORATE' &&
    tenancy.authorizedSignatoryUserId !== session.user.id
  ) {
    return NextResponse.json(
      { error: 'Only the authorized signatory can withdraw a corporate tenancy.' },
      { status: 403 },
    );
  }

  const landlordId = tenancy.room.property.landlordId;
  const propertyAddress = `${tenancy.room.property.address}, ${tenancy.room.property.city}`;

  const blocker = getUnstartedTenancyCancellationBlocker({
    tenancyStatus: tenancy.status,
    depositStatus: tenancy.depositStatus,
    depositAmount: tenancy.depositAmount,
    agreementStatus: tenancy.agreement?.status,
  });
  if (blocker) return NextResponse.json({ error: blocker }, { status: 409 });

  try {
    await deleteUnstartedTenancy({
      tenancyId: id,
      actorId: session.user.id,
      action: 'TENANCY_WITHDRAWN',
      reason: 'WITHDRAWN',
      ipAddress: getIp(request),
    });
  } catch (err) {
    if (err instanceof TenancyNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof TenancyCancellationBlockedError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }

  await createNotification(
    landlordId,
    'INVITATION_RESPONDED',
    'Tenant withdrew from tenancy',
    `${tenancy.tenant.name} has withdrawn from the pending tenancy at ${propertyAddress}. The room is now available again.`,
    `/dashboard/landlord/properties/${tenancy.room.propertyId}`,
  );

  return NextResponse.json({ ok: true });
}
