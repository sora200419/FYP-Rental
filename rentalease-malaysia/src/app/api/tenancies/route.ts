// src/app/api/tenancies/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { normalizeEmail } from '@/lib/emailAddress';
import { createNotification } from '@/lib/notifications';
import { sendInvitationEmail } from '@/lib/email';
import { buildCorporateTenancyCreateInput } from '@/lib/corporate-tenancy';
import { tenantReadableTenancyWhere } from '@/lib/corporate-tenancy-access';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';
import { runAfterResponse } from '@/lib/runAfter';
import { malaysiaTodayIso } from '@/lib/malaysiaTime';
import {
  buildPaginationMeta,
  parseLimitParam,
  parsePageParam,
} from '@/lib/pagination';

export async function GET(request: NextRequest) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { searchParams } = request.nextUrl;
  const pageParam = searchParams.get('page');
  const paginatedMode =
    pageParam !== null || searchParams.get('paginated') === 'true';
  const requestedPage = parsePageParam(pageParam);
  const pageSize = parseLimitParam(searchParams.get('limit'), 50, 100);
  const responseHeaders = { 'Cache-Control': 'private, no-store' };

  const role = session.user.role;

  if (role === 'LANDLORD') {
    const where = {
      room: { property: { landlordId: session.user.id } },
    };

    if (paginatedMode) {
      const total = await prisma.tenancy.count({ where });
      const pagination = buildPaginationMeta({
        total,
        page: requestedPage,
        pageSize,
      });
      const items = await prisma.tenancy.findMany({
        where,
        include: {
          tenant: {
            select: { id: true, name: true, email: true, phone: true },
          },
          room: {
            include: {
              property: {
                select: { id: true, address: true, city: true, state: true },
              },
            },
          },
          agreement: { select: { id: true, status: true } },
          rentPayments: {
            select: { id: true, status: true, dueDate: true, amount: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.pageSize,
      });
      return NextResponse.json({ items, pagination }, { headers: responseHeaders });
    }

    const tenancies = await prisma.tenancy.findMany({
      where,
      include: {
        tenant: {
          select: { id: true, name: true, email: true, phone: true },
        },
        room: {
          include: {
            property: {
              select: { id: true, address: true, city: true, state: true },
            },
          },
        },
        agreement: { select: { id: true, status: true } },
        rentPayments: {
          select: { id: true, status: true, dueDate: true, amount: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json(tenancies, { headers: responseHeaders });
  }

  const where = tenantReadableTenancyWhere(session.user.id);

  if (paginatedMode) {
    const total = await prisma.tenancy.count({ where });
    const pagination = buildPaginationMeta({
      total,
      page: requestedPage,
      pageSize,
    });
    const tenancies = await prisma.tenancy.findMany({
      where,
      include: {
        room: {
          include: {
            property: {
              include: {
                landlord: {
                  select: { id: true, name: true, email: true, phone: true },
                },
              },
            },
          },
        },
        agreement: { select: { id: true, status: true } },
        rentPayments: {
          select: { id: true, status: true, dueDate: true, amount: true },
          orderBy: { dueDate: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: pagination.skip,
      take: pagination.pageSize,
    });
    const items = tenancies.map((t) => ({
      ...t,
      agreement: t.agreement?.status === 'DRAFT' ? null : t.agreement,
    }));
    return NextResponse.json({ items, pagination }, { headers: responseHeaders });
  }

  const tenancies = await prisma.tenancy.findMany({
    where,
    include: {
      room: {
        include: {
          property: {
            include: {
              landlord: {
                select: { id: true, name: true, email: true, phone: true },
              },
            },
          },
        },
      },
      agreement: { select: { id: true, status: true } },
      rentPayments: {
        select: { id: true, status: true, dueDate: true, amount: true },
        orderBy: { dueDate: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  const sanitized = tenancies.map((t) => ({
    ...t,
    agreement: t.agreement?.status === 'DRAFT' ? null : t.agreement,
  }));
  return NextResponse.json(sanitized, { headers: responseHeaders });
}

export async function POST(request: Request) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const landlord = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, isVerified: true },
  });
  if (!landlord?.isVerified) {
    return NextResponse.json(
      { error: 'Please complete identity verification before inviting tenants.' },
      { status: 403 },
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const leasePartyType =
    body.leasePartyType === 'CORPORATE' ? 'CORPORATE' : 'INDIVIDUAL';
  const { roomId, tenantEmail, startDate, endDate, monthlyRent, depositAmount } =
    body;

  if (
    typeof roomId !== 'string' ||
    typeof startDate !== 'string' ||
    typeof endDate !== 'string' ||
    typeof monthlyRent !== 'number' ||
    typeof depositAmount !== 'number'
  ) {
    return NextResponse.json(
      { error: 'Missing required fields' },
      { status: 400 },
    );
  }

  if (!Number.isFinite(monthlyRent) || monthlyRent <= 0) {
    return NextResponse.json(
      { error: 'Monthly rent must be greater than zero' },
      { status: 400 },
    );
  }

  if (!Number.isFinite(depositAmount) || depositAmount < 0) {
    return NextResponse.json(
      { error: 'Deposit amount cannot be negative' },
      { status: 400 },
    );
  }

  // Dates arrive as YYYY-MM-DD strings and are compared lexically below, so
  // reject anything that is not a real calendar date in that format.
  const isIsoDate = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) &&
    new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
  if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
    return NextResponse.json(
      { error: 'Dates must be valid calendar dates (YYYY-MM-DD)' },
      { status: 400 },
    );
  }

  if (
    leasePartyType === 'INDIVIDUAL' &&
    (typeof tenantEmail !== 'string' || !tenantEmail.trim())
  ) {
    return NextResponse.json(
      { error: 'Tenant email is required' },
      { status: 400 },
    );
  }

  if (
    leasePartyType === 'CORPORATE' &&
    (
      typeof body.companyName !== 'string' ||
      !body.companyName.trim() ||
      typeof body.authorizedSignatoryName !== 'string' ||
      !body.authorizedSignatoryName.trim() ||
      typeof body.authorizedSignatoryEmail !== 'string' ||
      !body.authorizedSignatoryEmail.trim()
    )
  ) {
    return NextResponse.json(
      {
        error:
          'Company name, authorized signatory name, and authorized signatory email are required for corporate tenancies',
      },
      { status: 400 },
    );
  }

  if (leasePartyType === 'CORPORATE') {
    const rawOccupants = Array.isArray(body.occupants) ? body.occupants : [];
    if (rawOccupants.length > 20) {
      return NextResponse.json(
        { error: 'A maximum of 20 occupants can be listed during creation.' },
        { status: 400 },
      );
    }
    if (
      body.companyName.trim().length > 150 ||
      body.authorizedSignatoryName.trim().length > 120 ||
      (typeof body.companyRegistrationNo === 'string' && body.companyRegistrationNo.trim().length > 60) ||
      (typeof body.authorizedSignatoryIC === 'string' && body.authorizedSignatoryIC.trim().length > 30) ||
      (typeof body.authorizedSignatoryRole === 'string' && body.authorizedSignatoryRole.trim().length > 100)
    ) {
      return NextResponse.json(
        { error: 'One or more corporate tenancy fields exceed maximum length.' },
        { status: 400 },
      );
    }
  }

  const today = malaysiaTodayIso();
  if (startDate < today) {
    return NextResponse.json(
      { error: 'Start date cannot be in the past' },
      { status: 400 },
    );
  }

  if (endDate <= startDate) {
    return NextResponse.json(
      { error: 'End date must be after start date' },
      { status: 400 },
    );
  }

  const room = await prisma.room.findUnique({
    where: { id: roomId },
    include: {
      property: {
        select: {
          landlordId: true,
          address: true,
          city: true,
          isVerified: true,
        },
      },
    },
  });

  if (!room || room.property.landlordId !== session.user.id) {
    return NextResponse.json(
      { error: 'Room not found or access denied' },
      { status: 404 },
    );
  }

  if (!room.property.isVerified) {
    return NextResponse.json(
      {
        error:
          'This property has not been verified by an admin yet. You cannot invite tenants until it is approved.',
      },
      { status: 403 },
    );
  }

  if (!room.isAvailable) {
    return NextResponse.json(
      { error: 'Room is not available' },
      { status: 409 },
    );
  }

  let tenancy;
  let invitationRecipient:
    | { id: string; name: string | null; email: string | null }
    | null = null;
  let invitationEmail: string | null = null;
  let invitationName = 'Tenant';

  try {
  if (leasePartyType === 'INDIVIDUAL') {
    const tenant = await prisma.user.findFirst({
      where: {
        email: normalizeEmail(tenantEmail),
        role: 'TENANT',
        deletedAt: null,
        isSuspended: false,
      },
      select: { id: true, name: true, email: true, role: true },
    });

    if (!tenant) {
      return NextResponse.json(
        { error: 'No active tenant account found with that email address' },
        { status: 404 },
      );
    }

    tenancy = await prisma.$transaction(async (tx) => {
      const claimed = await tx.room.updateMany({ where: { id: roomId, isAvailable: true }, data: { isAvailable: false } });
      if (claimed.count === 0) throw new Error('ROOM_UNAVAILABLE');
      const created = await tx.tenancy.create({
        data: {
          roomId,
          tenantId: tenant.id,
          leasePartyType: 'INDIVIDUAL',
          startDate: new Date(startDate),
          endDate: new Date(endDate),
          monthlyRent,
          depositAmount,
          status: 'INVITED',
        },
        include: {
          room: {
            include: { property: { select: { address: true, city: true } } },
          },
          tenant: { select: { id: true, name: true, email: true } },
        },
      });
      return created;
    });

    invitationRecipient = tenant;
    invitationEmail = tenant.email;
    invitationName = tenant.name ?? 'Tenant';
  } else {
    const rawOccupants = Array.isArray(body.occupants)
      ? body.occupants.filter(
          (row: unknown): row is { name: string; icNumber?: string; phone?: string; roleLabel?: string } =>
            Boolean(row) && typeof row === 'object' && typeof (row as { name?: unknown }).name === 'string',
        )
      : [];
    const corporateInput = buildCorporateTenancyCreateInput({
      roomId,
      startDate,
      endDate,
      monthlyRent,
      depositAmount,
      companyName: body.companyName,
      companyRegistrationNo:
        typeof body.companyRegistrationNo === 'string' ? body.companyRegistrationNo : undefined,
      authorizedSignatoryName: body.authorizedSignatoryName,
      authorizedSignatoryIC:
        typeof body.authorizedSignatoryIC === 'string' ? body.authorizedSignatoryIC : undefined,
      authorizedSignatoryRole:
        typeof body.authorizedSignatoryRole === 'string' ? body.authorizedSignatoryRole : undefined,
      authorizedSignatoryEmail: body.authorizedSignatoryEmail,
      occupants: rawOccupants.map((o: { name: string; icNumber?: unknown; phone?: unknown; roleLabel?: unknown }) => ({
        name: o.name.slice(0, 100),
        icNumber: typeof o.icNumber === 'string' ? o.icNumber.slice(0, 30) : undefined,
        phone: typeof o.phone === 'string' ? o.phone.slice(0, 30) : undefined,
        roleLabel: typeof o.roleLabel === 'string' ? o.roleLabel.slice(0, 100) : undefined,
      })),
    });

    const authorizedSignatoryUser = corporateInput.authorizedSignatoryEmail
      ? await prisma.user.findFirst({
          where: {
            email: corporateInput.authorizedSignatoryEmail,
            role: 'TENANT',
            deletedAt: null,
            isSuspended: false,
          },
          select: { id: true, name: true, email: true, role: true },
        })
      : null;

    if (!authorizedSignatoryUser) {
      return NextResponse.json(
        {
          error:
            'The authorized signatory email must belong to an active tenant account before you can create a corporate tenancy.',
        },
        { status: 404 },
      );
    }

    tenancy = await prisma.$transaction(async (tx) => {
      const claimed = await tx.room.updateMany({ where: { id: roomId, isAvailable: true }, data: { isAvailable: false } });
      if (claimed.count === 0) throw new Error('ROOM_UNAVAILABLE');
      const created = await tx.tenancy.create({
        data: {
          roomId,
          tenantId: authorizedSignatoryUser.id,
          leasePartyType: 'CORPORATE',
          companyName: corporateInput.companyName,
          companyRegistrationNo: corporateInput.companyRegistrationNo,
          authorizedSignatoryName: corporateInput.authorizedSignatoryName,
          authorizedSignatoryIC: corporateInput.authorizedSignatoryIC,
          authorizedSignatoryRole: corporateInput.authorizedSignatoryRole,
          authorizedSignatoryUserId: authorizedSignatoryUser.id,
          startDate: new Date(corporateInput.startDate),
          endDate: new Date(corporateInput.endDate),
          monthlyRent: corporateInput.monthlyRent,
          depositAmount: corporateInput.depositAmount,
          status: 'INVITED',
          corporateOccupants: {
            create: corporateInput.occupants.map((occupant) => ({
              name: occupant.name,
              icNumber: occupant.icNumber,
              phone: occupant.phone,
              roleLabel: occupant.roleLabel,
            })),
          },
        },
        include: {
          room: {
            include: { property: { select: { address: true, city: true } } },
          },
          tenant: { select: { id: true, name: true, email: true } },
        },
      });
      return created;
    });

    invitationRecipient = authorizedSignatoryUser;
    invitationEmail = authorizedSignatoryUser.email;
    invitationName =
      authorizedSignatoryUser.name ?? corporateInput.authorizedSignatoryName;
  }
  } catch (err) {
    if (err instanceof Error && err.message === 'ROOM_UNAVAILABLE') {
      return NextResponse.json({ error: 'Room is no longer available' }, { status: 409 });
    }
    throw err;
  }

  if (invitationRecipient) {
    await createNotification(
      invitationRecipient.id,
      'INVITATION_RECEIVED',
      'New tenancy invitation',
      `You have received a tenancy invitation for ${room.property.address}, ${room.property.city}.`,
      tenantTenancyHref(tenancy.id),
    );
  }

  const landlordUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true },
  });

  if (invitationEmail) {
    runAfterResponse(
      () =>
        sendInvitationEmail(
          invitationEmail,
          invitationName,
          `${room.property.address}, ${room.property.city}`,
          landlordUser?.name ?? 'Your landlord',
          tenancy.id,
        ),
      'tenancies/create-invitation-email',
    );
  }

  return NextResponse.json(tenancy, { status: 201 });
}
