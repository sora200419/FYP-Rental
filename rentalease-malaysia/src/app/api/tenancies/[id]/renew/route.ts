// POST /api/tenancies/[id]/renew
// Landlord creates a renewal tenancy for the same room and tenant,
// linked via renewalOfTenancyId. The new tenancy starts in INVITED state
// so the tenant must re-accept before an agreement is drafted.
import { after, NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { syncRoomAvailability } from '@/lib/roomAvailability';
import { createNotification } from '@/lib/notifications';
import { sendInvitationEmail } from '@/lib/email';
import { z } from 'zod';
import { validateRenewalPeriod } from '@/lib/tenancyLifecycle';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';

const renewSchema = z.object({
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  monthlyRent: z.number().positive(),
  depositAmount: z.number().min(0),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const landlord = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, isVerified: true },
  });
  if (!landlord?.isVerified) {
    return NextResponse.json(
      { error: 'Please complete identity verification before renewing a tenancy.' },
      { status: 403 },
    );
  }

  const { id } = await params;

  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      room: { property: { landlordId: session.user.id } },
      status: { in: ['ACTIVE', 'EXPIRED'] },
    },
    select: {
      id: true,
      roomId: true,
      tenantId: true,
      endDate: true,
      leasePartyType: true,
      companyName: true,
      companyRegistrationNo: true,
      authorizedSignatoryName: true,
      authorizedSignatoryIC: true,
      authorizedSignatoryRole: true,
      authorizedSignatoryUserId: true,
      tenant: { select: { name: true, email: true, deletedAt: true, isSuspended: true } },
      authorizedSignatoryUser: {
        select: { name: true, email: true, deletedAt: true, isSuspended: true },
      },
      room: {
        select: {
          property: { select: { address: true, city: true, isVerified: true } },
        },
      },
      coTenants: {
        select: { name: true, icNumber: true, phone: true },
      },
      corporateOccupants: {
        where: { status: { in: ['UNLINKED', 'LINKED'] } },
        select: { name: true, icNumber: true, phone: true, roleLabel: true, linkedUserId: true, status: true },
      },
    },
  });

  if (!tenancy) return NextResponse.json({ error: 'Tenancy not found or not eligible for renewal' }, { status: 404 });

  if (!tenancy.room.property.isVerified) {
    return NextResponse.json(
      { error: 'This property must be verified by an admin before creating a renewal.' },
      { status: 403 },
    );
  }

  const recipientUser =
    tenancy.leasePartyType === 'CORPORATE' && tenancy.authorizedSignatoryUser
      ? tenancy.authorizedSignatoryUser
      : tenancy.tenant;
  if (recipientUser.deletedAt || recipientUser.isSuspended) {
    return NextResponse.json(
      { error: 'The tenant account is inactive or suspended and cannot receive a renewal offer.' },
      { status: 409 },
    );
  }

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const parsed = renewSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });

  const { startDate, endDate, monthlyRent, depositAmount } = parsed.data;

  const validationError = validateRenewalPeriod({
    currentEndDate: tenancy.endDate,
    startDate: new Date(startDate),
    endDate: new Date(endDate),
  });
  if (validationError)
    return NextResponse.json({ error: validationError }, { status: 400 });

  const renewalResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Room" WHERE id = ${tenancy.roomId} FOR UPDATE`;

    // Only one open renewal per tenancy, and the room must not be held by any
    // tenancy other than the one being renewed.
    const conflicting = await tx.tenancy.findFirst({
      where: {
        roomId: tenancy.roomId,
        id: { not: tenancy.id },
        status: { in: ['INVITED', 'PENDING', 'ACTIVE'] },
      },
      select: { id: true },
    });
    if (conflicting) {
      return { conflict: true as const, tenancyId: null };
    }

    const created = await tx.tenancy.create({
      data: {
        roomId: tenancy.roomId,
        tenantId: tenancy.tenantId,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        monthlyRent,
        depositAmount,
        status: 'INVITED',
        renewalOfTenancyId: tenancy.id,
        // Carry the lease party and roster over so renewals stay complete.
        leasePartyType: tenancy.leasePartyType,
        companyName: tenancy.companyName,
        companyRegistrationNo: tenancy.companyRegistrationNo,
        authorizedSignatoryName: tenancy.authorizedSignatoryName,
        authorizedSignatoryIC: tenancy.authorizedSignatoryIC,
        authorizedSignatoryRole: tenancy.authorizedSignatoryRole,
        authorizedSignatoryUserId: tenancy.authorizedSignatoryUserId,
        ...(tenancy.coTenants.length > 0
          ? {
              coTenants: {
                create: tenancy.coTenants.map((c) => ({
                  name: c.name,
                  icNumber: c.icNumber,
                  phone: c.phone,
                })),
              },
            }
          : {}),
        ...(tenancy.corporateOccupants.length > 0
          ? {
              corporateOccupants: {
                create: tenancy.corporateOccupants.map((o) => ({
                  name: o.name,
                  icNumber: o.icNumber,
                  phone: o.phone,
                  roleLabel: o.roleLabel,
                  linkedUserId: o.linkedUserId,
                  status: o.status,
                })),
              },
            }
          : {}),
      },
      select: { id: true },
    });
    await syncRoomAvailability(tx, tenancy.roomId);
    return { conflict: false as const, tenancyId: created.id };
  });

  if (renewalResult.conflict || !renewalResult.tenancyId) {
    return NextResponse.json(
      { error: 'This room already has a pending renewal or another open tenancy.' },
      { status: 409 },
    );
  }

  const renewalId = renewalResult.tenancyId;
  await createNotification(
    tenancy.tenantId,
    'INVITATION_RECEIVED',
    'Tenancy renewal offer',
    'Your landlord has offered to renew your tenancy. Review the new terms and accept or decline.',
    tenantTenancyHref(renewalId),
  );

  const recipientEmail = recipientUser.email;
  const recipientName = recipientUser.name ?? 'Tenant';
  const propertyLabel = `${tenancy.room.property.address}, ${tenancy.room.property.city}`;
  const landlordName = landlord.name ?? 'Your landlord';
  if (recipientEmail) {
    after(async () => {
      await sendInvitationEmail(
        recipientEmail,
        recipientName,
        propertyLabel,
        landlordName,
        renewalId,
      ).catch((err) => console.error('[renew] invitation email failed:', err));
    });
  }

  return NextResponse.json({ tenancyId: renewalId }, { status: 201 });
}
