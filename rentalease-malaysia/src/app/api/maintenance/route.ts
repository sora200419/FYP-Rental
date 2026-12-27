// GET, POST /api/maintenance
// Manages maintenance & repair tickets linked to AgreementPreferences (Step 4).
import { after, NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { validateUpload } from '@/lib/uploadValidation';
import { deletePrivateAsset, uploadMaintenancePhoto } from '@/lib/cloudinary';
import { maintenancePhotoFileHref } from '@/lib/privateFiles';
import { createNotification } from '@/lib/notifications';
import { sendMaintenanceTicketEmail } from '@/lib/email';
import {
  computeMaintenanceSlaDueAt,
  isMaintenanceSlaBreached,
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_CATEGORY_LABELS,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_STATUSES,
  resolveMaintenanceResponsibility,
  type MaintenanceCategoryValue,
  type MaintenancePriorityValue,
  type MaintenanceStatusValue,
} from '@/lib/maintenance';

const MAX_INITIAL_PHOTOS = 4;

const createSchema = z.object({
  tenancyId: z.string().trim().min(1, 'Please select a tenancy'),
  category: z.enum(MAINTENANCE_CATEGORIES),
  priority: z.enum(MAINTENANCE_PRIORITIES).default('NORMAL'),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
  description: z
    .string()
    .trim()
    .min(5, 'Description must be at least 5 characters')
    .max(3000),
});

function serializeTicket(ticket: {
  id: string;
  tenancyId: string;
  reportedById: string;
  category: string;
  priority: string;
  status: string;
  title: string;
  description: string;
  responsibleParty: string | null;
  slaDueAt: Date | null;
  estimatedCost: { toString(): string } | null;
  actualCost: { toString(): string } | null;
  resolutionNote: string | null;
  resolvedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  reportedBy: { id: string; name: string; role: string };
  tenancy: {
    id: string;
    room: {
      label: string;
      property: { address: string; city: string; landlordId: string };
    };
  };
  photos: Array<{
    id: string;
    caption: string | null;
    isResolution: boolean;
    uploadedById: string;
    createdAt: Date;
  }>;
  comments: Array<{
    id: string;
    body: string;
    createdAt: Date;
    author: { id: string; name: string; role: string };
  }>;
}) {
  return {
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
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const tenancyId = request.nextUrl.searchParams.get('tenancyId')?.trim() || undefined;
  const statusRaw = request.nextUrl.searchParams.get('status')?.trim().toUpperCase();
  const statusFilter =
    statusRaw && (MAINTENANCE_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as MaintenanceStatusValue)
      : undefined;

  const userId = session.user.id;
  const tenancyScope =
    session.user.role === 'LANDLORD'
      ? { room: { property: { landlordId: userId } } }
      : { OR: [{ tenantId: userId }, { authorizedSignatoryUserId: userId }] };

  const tickets = await prisma.maintenanceTicket.findMany({
    where: {
      ...(tenancyId ? { tenancyId } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      tenancy: tenancyScope,
    },
    include: {
      reportedBy: { select: { id: true, name: true, role: true } },
      tenancy: {
        select: {
          id: true,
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
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(
    { tickets: tickets.map(serializeTicket) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const contentType = request.headers.get('content-type') ?? '';
  const isMultipart = contentType.toLowerCase().includes('multipart/form-data');

  let rawPayload: unknown;
  const fileEntries: File[] = [];

  if (isMultipart) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
    }
    rawPayload = {
      tenancyId: String(formData.get('tenancyId') ?? ''),
      category: String(formData.get('category') ?? ''),
      priority: String(formData.get('priority') ?? 'NORMAL'),
      title: String(formData.get('title') ?? ''),
      description: String(formData.get('description') ?? ''),
    };

    const collected = [...formData.getAll('files'), ...formData.getAll('file')];
    for (const entry of collected) {
      if (entry instanceof File && entry.size > 0) {
        fileEntries.push(entry);
      }
    }
    if (fileEntries.length > MAX_INITIAL_PHOTOS) {
      return NextResponse.json(
        { error: `You can attach up to ${MAX_INITIAL_PHOTOS} photos when creating a ticket.` },
        { status: 400 },
      );
    }
  } else {
    rawPayload = await request.json().catch(() => null);
  }

  const parsed = createSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request body' },
      { status: 400 },
    );
  }

  const userId = session.user.id;
  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id: parsed.data.tenancyId,
      OR: [
        { tenantId: userId },
        { authorizedSignatoryUserId: userId },
        { room: { property: { landlordId: userId } } },
      ],
    },
    include: {
      agreementPreferences: {
        select: {
          minorRepairThreshold: true,
          minorRepairResponsible: true,
          plumbingResponsible: true,
          electricalResponsible: true,
          applianceResponsible: true,
          structuralResponsible: true,
          acServicing: true,
          pestControl: true,
          urgentResponseTime: true,
        },
      },
      tenant: { select: { id: true, name: true, email: true } },
      room: {
        select: {
          label: true,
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
  });

  if (!tenancy) {
    return NextResponse.json(
      { error: 'Tenancy not found or access denied' },
      { status: 404 },
    );
  }

  if (tenancy.status === 'INVITED') {
    return NextResponse.json(
      { error: 'Maintenance tickets can only be opened after the tenancy invitation is accepted.' },
      { status: 409 },
    );
  }

  const uploadedAssets: Array<{ url: string; publicId: string }> = [];
  try {
    if (fileEntries.length > 0) {
      const rate = await enforceLimit(
        uploadRateLimit,
        userId,
        'Too many uploads. Please wait a while before attaching more photos.',
      );
      if (!rate.allowed) {
        return NextResponse.json({ error: rate.message }, { status: 429 });
      }

      for (const file of fileEntries) {
        const validation = await validateUpload(file, {
          allowed: ['jpeg', 'png', 'webp', 'heic'],
        });
        if (!validation.ok) {
          for (const prev of uploadedAssets) {
            await deletePrivateAsset(prev).catch(() => {});
          }
          return NextResponse.json({ error: validation.error }, { status: 400 });
        }
        const uploaded = await uploadMaintenancePhoto(
          validation.file.buffer,
          validation.file.mimeType,
        );
        uploadedAssets.push(uploaded);
      }
    }

    const now = new Date();
    const responsibility = resolveMaintenanceResponsibility(
      parsed.data.category as MaintenanceCategoryValue,
      tenancy.agreementPreferences,
    );
    const slaDueAt = computeMaintenanceSlaDueAt(
      parsed.data.priority as MaintenancePriorityValue,
      tenancy.agreementPreferences?.urgentResponseTime,
      now,
    );

    const ticket = await prisma.maintenanceTicket.create({
      data: {
        tenancyId: tenancy.id,
        reportedById: userId,
        category: parsed.data.category,
        priority: parsed.data.priority,
        status: 'OPEN',
        title: parsed.data.title,
        description: parsed.data.description,
        responsibleParty: responsibility.code,
        slaDueAt,
        ...(uploadedAssets.length > 0
          ? {
              photos: {
                create: uploadedAssets.map((asset) => ({
                  uploadedById: userId,
                  imageUrl: asset.url,
                  publicId: asset.publicId,
                  isResolution: false,
                })),
              },
            }
          : {}),
      },
      include: {
        reportedBy: { select: { id: true, name: true, role: true } },
        tenancy: {
          select: {
            id: true,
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
        },
      },
    });

    const isLandlordActor = tenancy.room.property.landlordId === userId;
    const recipient = isLandlordActor ? tenancy.tenant : tenancy.room.property.landlord;
    const linkPath = isLandlordActor
      ? '/dashboard/tenant/maintenance'
      : '/dashboard/landlord/maintenance';
    const propertyAddress = `${tenancy.room.property.address}, ${tenancy.room.property.city}`;
    const categoryLabel =
      MAINTENANCE_CATEGORY_LABELS[parsed.data.category as MaintenanceCategoryValue];

    await createNotification(
      recipient.id,
      'MAINTENANCE_TICKET_CREATED',
      `New maintenance request: ${ticket.title}`,
      `${parsed.data.priority} · ${categoryLabel} at ${propertyAddress}. Responsibility: ${responsibility.label}.`,
      linkPath,
    );

    after(async () => {
      await sendMaintenanceTicketEmail(
        recipient.email,
        recipient.name,
        propertyAddress,
        ticket.title,
        parsed.data.priority,
        categoryLabel,
        linkPath,
      ).catch((err) => console.error('[maintenance] email failed:', err));
    });

    return NextResponse.json({ ticket: serializeTicket(ticket) }, { status: 201 });
  } catch (error) {
    for (const asset of uploadedAssets) {
      await deletePrivateAsset(asset).catch(() => {});
    }
    console.error('[maintenance] POST failed:', error);
    return NextResponse.json(
      { error: 'Failed to create maintenance ticket' },
      { status: 500 },
    );
  }
}
