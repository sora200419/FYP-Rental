// src/app/api/tenancies/[id]/respond/route.ts
import { NextResponse } from 'next/server';
import { canLegallySignCorporateAgreement } from '@/lib/corporate-tenancy-access';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import {
  deleteUnstartedTenancy,
  TenancyCancellationBlockedError,
  TenancyNotFoundError,
} from '@/lib/tenancyCancellation';
import { createNotification } from '@/lib/notifications';
import { getIp } from '@/lib/audit';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const action =
    body && typeof body === 'object' ? (body as { action?: unknown }).action : undefined;

  if (typeof action !== 'string' || !['ACCEPT', 'DECLINE'].includes(action)) {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  }

  const tenancy = await prisma.tenancy.findUnique({
    where: { id },
    include: {
      room: {
        include: {
          property: {
            select: { landlordId: true, address: true, city: true },
          },
        },
      },
      tenant: { select: { id: true, name: true, isVerified: true } },
      authorizedSignatoryUser: {
        select: { id: true, name: true, isVerified: true },
      },
    },
  });

  if (!tenancy) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  const isCorporate = tenancy.leasePartyType === 'CORPORATE';
  const isAuthorizedSignatory =
    !!tenancy.authorizedSignatoryUserId &&
    tenancy.authorizedSignatoryUserId === session.user.id;
  const canRespondToInvitation = isCorporate
    ? canLegallySignCorporateAgreement({
        leasePartyType: tenancy.leasePartyType,
        isAuthorizedSignatory,
      })
    : tenancy.tenantId === session.user.id;

  if (!canRespondToInvitation) {
    if (isCorporate) {
      return NextResponse.json(
        {
          error:
            'Only the authorized signatory can accept this corporate tenancy invitation.',
        },
        { status: 403 },
      );
    }

    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  if (tenancy.status !== 'INVITED') {
    return NextResponse.json(
      { error: 'This invitation has already been responded to' },
      { status: 409 },
    );
  }

  const landlordId = tenancy.room.property.landlordId;
  const propertyAddress = tenancy.room.property.address;
  const respondingUser = isCorporate
    ? tenancy.authorizedSignatoryUser
    : tenancy.tenant;
  const responderName =
    respondingUser?.name ??
    (isCorporate ? tenancy.authorizedSignatoryName : tenancy.tenant.name);

  if (action === 'ACCEPT') {
    if (!respondingUser?.isVerified) {
      return NextResponse.json(
        {
          error:
            'You must complete identity verification before accepting an invitation. Please wait for admin approval of your identity documents.',
        },
        { status: 403 },
      );
    }

    const accepted = await prisma.tenancy.updateMany({
      where: { id, status: 'INVITED' },
      data: { status: 'PENDING' },
    });

    if (accepted.count === 0) {
      return NextResponse.json(
        { error: 'This invitation has already been responded to' },
        { status: 409 },
      );
    }

    await createNotification(
      landlordId,
      'INVITATION_RESPONDED',
      'Tenant accepted your invitation',
      `${responderName} accepted the tenancy invitation for ${propertyAddress}.`,
      `/dashboard/landlord/tenancies/${id}`,
    );

    return NextResponse.json({ ok: true, status: 'PENDING' });
  }

  try {
    await deleteUnstartedTenancy({
      tenancyId: id,
      actorId: session.user.id,
      action: 'TENANCY_DECLINED',
      reason: 'DECLINED',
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
    'Tenant declined your invitation',
    `${responderName} declined the tenancy invitation for ${propertyAddress}.`,
    `/dashboard/landlord/properties/${tenancy.room.propertyId}`,
  );

  return NextResponse.json({ ok: true, status: 'DECLINED' });
}
