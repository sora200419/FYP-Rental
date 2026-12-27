import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { PageHeader } from '@/components/ui/RedesignPrimitives';
import MaintenanceBoardClient from '@/components/ui/MaintenanceBoardClient';
import { isMaintenanceSlaBreached } from '@/lib/maintenance';
import { maintenancePhotoFileHref } from '@/lib/privateFiles';
import { t, toLanguage } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function LandlordMaintenancePage({
  searchParams,
}: {
  searchParams: Promise<{ tenancyId?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'LANDLORD') redirect('/login');
  const lang = toLanguage(session.user.language);
  const { tenancyId } = await searchParams;

  const userId = session.user.id;
  const [tenancies, tickets] = await Promise.all([
    prisma.tenancy.findMany({
      where: {
        room: { property: { landlordId: userId } },
      },
      select: {
        id: true,
        status: true,
        room: {
          select: {
            label: true,
            property: { select: { address: true, city: true } },
          },
        },
        tenant: { select: { name: true } },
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
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.maintenanceTicket.findMany({
      where: {
        tenancy: { room: { property: { landlordId: userId } } },
      },
      include: {
        reportedBy: { select: { id: true, name: true, role: true } },
        tenancy: {
          select: {
            room: {
              select: {
                label: true,
                property: { select: { address: true, city: true } },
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
    }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow={t('nav_maintenance', lang)}
        title={t('maint_title', lang)}
        description={t('maint_desc_landlord', lang)}
      />
      <MaintenanceBoardClient
        role="LANDLORD"
        initialTenancyId={tenancyId}
        tenancies={tenancies.map((tn) => ({
          id: tn.id,
          status: tn.status,
          label: `${tn.room.property.address}, ${tn.room.property.city} (${tn.room.label} — ${tn.tenant.name})`,
          agreementPreferences: tn.agreementPreferences
            ? {
                ...tn.agreementPreferences,
                minorRepairThreshold: Number(tn.agreementPreferences.minorRepairThreshold),
              }
            : null,
        }))}
        initialTickets={tickets.map((tk) => ({
          id: tk.id,
          tenancyId: tk.tenancyId,
          reportedById: tk.reportedById,
          category: tk.category,
          priority: tk.priority,
          status: tk.status,
          title: tk.title,
          description: tk.description,
          responsibleParty: tk.responsibleParty,
          slaDueAt: tk.slaDueAt?.toISOString() ?? null,
          slaBreached: isMaintenanceSlaBreached(tk.status, tk.slaDueAt),
          estimatedCost: tk.estimatedCost !== null ? Number(tk.estimatedCost) : null,
          actualCost: tk.actualCost !== null ? Number(tk.actualCost) : null,
          resolutionNote: tk.resolutionNote,
          resolvedAt: tk.resolvedAt?.toISOString() ?? null,
          closedAt: tk.closedAt?.toISOString() ?? null,
          createdAt: tk.createdAt.toISOString(),
          updatedAt: tk.updatedAt.toISOString(),
          reportedBy: tk.reportedBy,
          propertyAddress: `${tk.tenancy.room.property.address}, ${tk.tenancy.room.property.city}`,
          roomLabel: tk.tenancy.room.label,
          photos: tk.photos.map((p) => ({
            id: p.id,
            imageUrl: maintenancePhotoFileHref(p.id),
            caption: p.caption,
            isResolution: p.isResolution,
            uploadedById: p.uploadedById,
            createdAt: p.createdAt.toISOString(),
          })),
          comments: tk.comments.map((c) => ({
            id: c.id,
            body: c.body,
            createdAt: c.createdAt.toISOString(),
            author: c.author,
          })),
        }))}
      />
    </div>
  );
}
