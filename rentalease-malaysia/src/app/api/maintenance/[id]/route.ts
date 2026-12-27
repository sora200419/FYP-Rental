// GET, PATCH /api/maintenance/[id]
import { after, NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { logAudit, getIp } from '@/lib/audit';
import { createNotification } from '@/lib/notifications';
import { sendMaintenanceUpdateEmail } from '@/lib/email';
import { maintenancePhotoFileHref } from '@/lib/privateFiles';
import {
  canTransitionMaintenanceStatus,
  isMaintenanceSlaBreached,
  MAINTENANCE_STATUS_LABELS,
  MAINTENANCE_STATUSES,
  type MaintenanceStatusValue,
} from '@/lib/maintenance';

const patchSchema = z.object({
  status: z.enum(MAINTENANCE_STATUSES).optional(),
  estimatedCost: z.number().min(0).max(1_000_000).nullable().optional(),
  actualCost: z.number().min(0).max(1_000_000).nullable().optional(),
  resolutionNote: z.string().trim().max(2000).nullable().optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT', 'ADMIN']);
  if (!auth.ok) return auth.response;
  const { session } = auth;
  const { id } = await params;

  const userId = session.user.id;
  const ticket = await prisma.maintenanceTicket.findUnique({
    where: { id },
    include: {
      reportedBy: { select: { id: true, name: true, role: true } },
      tenancy: {
        select: {
          id: true,
          tenantId: true,
          authorizedSignatoryUserId: true,
          room: {
            select: {
              label: true,
              property: { select: { address: true, city: true, landlordId: true } },
            },
          },
        },
      },
      photos: {
        select: {
          id: true,
          caption: true,
          isResolution: true,
          uploadedById: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      },
      comments: {
        select: {
          id: true,
          body: true,
          createdAt: true,
          author: { select: { id: true, name: true, role: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!ticket) {
    return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  }

  const allowed =
    session.user.role === 'ADMIN' ||
    ticket.tenancy.tenantId === userId ||
    ticket.tenancy.authorizedSignatoryUserId === userId ||
    ticket.tenancy.room.property.landlordId === userId;

  if (!allowed) {
    return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  }

  return NextResponse.json({
    ticket: {
      id: ticket.id,
      tenancyId: ticket.tenancyId,
      reportedById: ticket.reportedById,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      title: ticket.title,
      description: ticket.description,
      responsibleParty: ticket.responsibleParty,
      slaDueAt: ticket.slaDueAt?.toISOString() ?? null,
      slaBreached: isMaintenanceSlaBreached(ticket.status, ticket.slaDueAt),
      estimatedCost: ticket.estimatedCost !== null ? Number(ticket.estimatedCost) : null,
      actualCost: ticket.actualCost !== null ? Number(ticket.actualCost) : null,
      resolutionNote: ticket.resolutionNote,
      resolvedAt: ticket.resolvedAt?.toISOString() ?? null,
      closedAt: ticket.closedAt?.toISOString() ?? null,
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
      reportedBy: ticket.reportedBy,
      propertyAddress: `${ticket.tenancy.room.property.address}, ${ticket.tenancy.room.property.city}`,
      roomLabel: ticket.tenancy.room.label,
      photos: ticket.photos.map((p) => ({
        id: p.id,
        imageUrl: maintenancePhotoFileHref(p.id),
        caption: p.caption,
        isResolution: p.isResolution,
        uploadedById: p.uploadedById,
        createdAt: p.createdAt.toISOString(),
      })),
      comments: ticket.comments.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        author: c.author,
      })),
    },
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request body' },
      { status: 400 },
    );
  }

  const { id } = await params;
  const userId = session.user.id;
  const actorRole = session.user.role === 'LANDLORD' ? 'LANDLORD' : 'TENANT';

  const ticket = await prisma.maintenanceTicket.findUnique({
    where: { id },
    include: {
      tenancy: {
        select: {
          id: true,
          tenantId: true,
          authorizedSignatoryUserId: true,
          tenant: { select: { id: true, name: true, email: true } },
          room: {
            select: {
              property: {
                select: {
                  address: true,
                  city: true,
                  landlordId: true,
                  landlord: { select: { id: true, name: true, email: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!ticket) {
    return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  }

  const isLandlord = ticket.tenancy.room.property.landlordId === userId;
  const isTenant =
    ticket.tenancy.tenantId === userId ||
    ticket.tenancy.authorizedSignatoryUserId === userId;

  if (!isLandlord && !isTenant) {
    return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  }

  const editsCostOrNote =
    parsed.data.estimatedCost !== undefined ||
    parsed.data.actualCost !== undefined ||
    parsed.data.resolutionNote !== undefined;

  if (editsCostOrNote && !isLandlord) {
    return NextResponse.json(
      { error: 'Only the landlord can update repair costs or resolution notes.' },
      { status: 403 },
    );
  }

  const nextStatus = parsed.data.status as MaintenanceStatusValue | undefined;
  if (
    nextStatus &&
    !canTransitionMaintenanceStatus({
      from: ticket.status as MaintenanceStatusValue,
      to: nextStatus,
      actorRole: isLandlord ? 'LANDLORD' : actorRole,
    })
  ) {
    return NextResponse.json(
      { error: `Cannot change ticket status from ${ticket.status} to ${nextStatus}.` },
      { status: 409 },
    );
  }

  const now = new Date();
  const data: Record<string, unknown> = {};
  if (nextStatus && nextStatus !== ticket.status) {
    data.status = nextStatus;
    if (nextStatus === 'RESOLVED') data.resolvedAt = now;
    if (nextStatus === 'CLOSED') data.closedAt = now;
    if (nextStatus === 'OPEN') {
      data.resolvedAt = null;
      data.closedAt = null;
    }
  }
  if (parsed.data.estimatedCost !== undefined) data.estimatedCost = parsed.data.estimatedCost;
  if (parsed.data.actualCost !== undefined) data.actualCost = parsed.data.actualCost;
  if (parsed.data.resolutionNote !== undefined) {
    data.resolutionNote = parsed.data.resolutionNote || null;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: 'No updates provided.' }, { status: 400 });
  }

  const updated = await prisma.maintenanceTicket.update({
    where: { id: ticket.id },
    data,
    select: {
      id: true,
      status: true,
      estimatedCost: true,
      actualCost: true,
      resolutionNote: true,
      resolvedAt: true,
      closedAt: true,
    },
  });

  await logAudit({
    actorId: userId,
    action: 'MAINTENANCE_TICKET_UPDATED',
    entityName: 'MaintenanceTicket',
    entityId: ticket.id,
    previousData: {
      status: ticket.status,
      estimatedCost: ticket.estimatedCost !== null ? Number(ticket.estimatedCost) : null,
      actualCost: ticket.actualCost !== null ? Number(ticket.actualCost) : null,
      resolutionNote: ticket.resolutionNote,
    },
    ipAddress: getIp(request),
  });

  const recipient = isLandlord ? ticket.tenancy.tenant : ticket.tenancy.room.property.landlord;
  const linkPath = isLandlord
    ? '/dashboard/tenant/maintenance'
    : '/dashboard/landlord/maintenance';
  const statusLabel = MAINTENANCE_STATUS_LABELS[updated.status as MaintenanceStatusValue];
  const propertyAddress = `${ticket.tenancy.room.property.address}, ${ticket.tenancy.room.property.city}`;

  await createNotification(
    recipient.id,
    'MAINTENANCE_TICKET_UPDATED',
    `Maintenance updated (${statusLabel}): ${ticket.title}`,
    updated.resolutionNote
      ? `${propertyAddress} — ${updated.resolutionNote}`
      : `${propertyAddress} — Status changed to ${statusLabel}.`,
    linkPath,
  );

  after(async () => {
    await sendMaintenanceUpdateEmail(
      recipient.email,
      recipient.name,
      propertyAddress,
      ticket.title,
      statusLabel,
      updated.resolutionNote,
      linkPath,
    ).catch((err) => console.error('[maintenance] update email failed:', err));
  });

  return NextResponse.json({
    ok: true,
    ticket: {
      id: updated.id,
      status: updated.status,
      estimatedCost: updated.estimatedCost !== null ? Number(updated.estimatedCost) : null,
      actualCost: updated.actualCost !== null ? Number(updated.actualCost) : null,
      resolutionNote: updated.resolutionNote,
      resolvedAt: updated.resolvedAt?.toISOString() ?? null,
      closedAt: updated.closedAt?.toISOString() ?? null,
    },
  });
}
