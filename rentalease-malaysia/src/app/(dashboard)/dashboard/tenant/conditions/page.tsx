import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import ConditionReportCard from '@/components/ui/ConditionReportCard';
import ConditionPhotoUploader from '@/components/ui/ConditionPhotoUploader';
import CreateConditionReport from '@/components/ui/CreateConditionReport';
import ConditionChecklistEditor from '@/components/ui/ConditionChecklistEditor';
import {
  CONDITION_VISIBLE_TENANCY_STATUSES,
  getTenantConditionsHref,
} from '@/lib/conditionReports';
import {
  canEditConditionChecklist,
  canReviewConditionReport,
  canUploadConditionPhoto,
} from '@/lib/conditionReportWorkflow';
import { conditionPhotoFileHref } from '@/lib/privateFiles';
import {
  resolveTenantTenancyAccess,
  tenantReadableTenancyWhere,
} from '@/lib/corporate-tenancy-access';
import { statusLabel, t, toLanguage } from '@/lib/i18n';

export default async function TenantConditionsPage({
  searchParams,
}: {
  searchParams: Promise<{ tenancyId?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'TENANT') redirect('/login');
  const lang = toLanguage(session.user.language);

  const { tenancyId } = await searchParams;
  const tenancies = await prisma.tenancy.findMany({
    where: {
      ...tenantReadableTenancyWhere(session.user.id),
      status: { in: [...CONDITION_VISIBLE_TENANCY_STATUSES] },
    },
    include: {
      room: {
        include: {
          property: {
            include: {
              landlord: { select: { name: true } },
            },
          },
        },
      },
      corporateOccupants: {
        where: { linkedUserId: session.user.id, status: 'LINKED' },
        select: { linkedUserId: true, status: true },
      },
      conditionReports: {
        select: {
          status: true,
          createdById: true,
          reviewedById: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const isOccupantOnly = (item: (typeof tenancies)[number]) =>
    resolveTenantTenancyAccess(
      {
        tenantId: item.tenantId,
        authorizedSignatoryUserId: item.authorizedSignatoryUserId,
        leasePartyType: item.leasePartyType,
        corporateOccupants: item.corporateOccupants,
      },
      session.user.id,
    ) === 'CORPORATE_OCCUPANT';

  const hasReviewableReport = (item: (typeof tenancies)[number]) =>
    !isOccupantOnly(item) &&
    item.conditionReports.some((r) =>
      canReviewConditionReport({
        status: r.status,
        createdById: r.createdById,
        reviewedById: r.reviewedById,
        currentUserId: session.user.id,
      }),
    );

  const tenancy = tenancyId
    ? (tenancies.find((item) => item.id === tenancyId) ?? null)
    : (tenancies.find(hasReviewableReport) ??
      tenancies.find((item) => item.status === 'ACTIVE') ??
      tenancies[0] ??
      null);

  if (!tenancy) {
    return (
      <div>
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-white">
            {t('cond_page_title', lang)}
          </h1>
          <p className="text-white/50 mt-1 text-sm">
            {t('cond_tenant_no_tenancy_desc', lang)}
          </p>
        </div>
        <div className="text-center py-20 bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)]">
          <svg className="w-12 h-12 text-white/20 mb-4 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <p className="text-white/70 font-semibold text-lg">
            {tenancyId ? t('cond_tenancy_not_found', lang) : t('cond_no_active_tenancy', lang)}
          </p>
          <p className="text-white/40 text-sm mt-1">
            {tenancyId ? t('cond_no_tenancy_help_missing', lang) : t('cond_no_tenancy_help_none', lang)}
          </p>
        </div>
      </div>
    );
  }

  const isLinkedCorporateOccupantOnly = isOccupantOnly(tenancy);

  const allReports = await prisma.conditionReport.findMany({
    where: { tenancyId: tenancy.id },
    include: {
      createdBy: { select: { id: true, name: true, role: true } },
      reviewedBy: { select: { id: true, name: true } },
      photos: {
        select: {
          id: true,
          room: true,
          imageUrl: true,
          caption: true,
          uploadedById: true,
          capturedAt: true,
          cameraModel: true,
        },
        orderBy: { createdAt: 'asc' },
      },
      checklistItems: { orderBy: { area: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const reports = allReports.filter(
    (r) => !(r.status === 'DRAFT' && r.createdBy.id !== session.user.id),
  );

  const moveInExists = reports.some((r) => r.type === 'MOVE_IN');
  const moveOutExists = reports.some((r) => r.type === 'MOVE_OUT');
  const canCompare = moveInExists && moveOutExists;

  const pendingAck = isLinkedCorporateOccupantOnly
    ? 0
    : reports.filter((r) =>
        canReviewConditionReport({
          status: r.status,
          createdById: r.createdBy.id,
          reviewedById: r.reviewedById,
          currentUserId: session.user.id,
        }),
      ).length;

  return (
    <div className="max-w-4xl">
      {tenancies.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-5">
          {tenancies.map((item) => {
            const selected = item.id === tenancy.id;
            const needsReview = hasReviewableReport(item);
            const itemOccupantOnly = isOccupantOnly(item);
            return (
              <Link
                key={item.id}
                href={getTenantConditionsHref(item.id)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  selected
                    ? 'bg-[rgba(196,154,60,0.18)] border-[#C49A3C] text-[#E8B84B]'
                    : 'bg-[#1C2740] border-white/10 text-white/60 hover:text-white hover:border-white/25'
                }`}
              >
                <span className="truncate max-w-[200px]">
                  {item.room.property.address}
                </span>
                <span className="text-[10px] uppercase opacity-70">
                  {statusLabel('tenancy', item.status, lang)}
                </span>
                {itemOccupantOnly && (
                  <span className="text-[10px] text-[#E8B84B]">· {t('corp_readonly_badge', lang)}</span>
                )}
                {needsReview && (
                  <span className="w-2 h-2 rounded-full bg-amber-400" title={t('cond_review_required_title', lang)} />
                )}
              </Link>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-4 mb-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-white">
            {t('cond_page_title', lang)}
          </h1>
          <p className="text-white/50 text-sm mt-1">
            {tenancy.room.property.address}, {tenancy.room.property.city}{' '}
            &middot; {t('landlord_named', lang, { name: tenancy.room.property.landlord.name })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          {pendingAck > 0 && (
            <span className="bg-amber-500 text-white text-xs font-bold px-2.5 py-1 rounded-full">
              {t('cond_to_review_badge', lang, { count: pendingAck })}
            </span>
          )}
          {canCompare && (
            <Link
              href={`/dashboard/tenant/conditions/compare?tenancyId=${encodeURIComponent(tenancy.id)}`}
              className="inline-flex shrink-0 items-center whitespace-nowrap text-sm font-medium px-4 py-2 rounded-lg border border-[rgba(196,154,60,0.2)] text-white/70 hover:bg-white/5 transition-colors bg-[#1C2740]"
            >
              {t('cond_compare_btn', lang)}
            </Link>
          )}
          {!isLinkedCorporateOccupantOnly && (
            <CreateConditionReport tenancyId={tenancy.id} tenancyStatus={tenancy.status} />
          )}
        </div>
      </div>

      {isLinkedCorporateOccupantOnly ? (
        <div className="bg-[rgba(196,154,60,0.08)] border border-[rgba(196,154,60,0.25)] rounded-xl px-5 py-4 mb-6">
          <p className="text-[#E8B84B] text-sm font-semibold">
            {t('corp_readonly_banner_title', lang)}
          </p>
          <p className="text-[#E8B84B]/80 text-xs mt-1">
            {t('corp_readonly_conditions_desc', lang)}
          </p>
        </div>
      ) : (
        <div className="bg-[rgba(196,154,60,0.08)] border border-[rgba(196,154,60,0.25)] rounded-xl px-5 py-4 mb-6">
          <p className="text-[#C49A3C] text-sm font-medium">
            {t('cond_info_tenant_title', lang)}
          </p>
          <p className="text-[#C49A3C]/70 text-xs mt-1">
            {t('cond_info_tenant_desc', lang)}
          </p>
        </div>
      )}

      {reports.length === 0 ? (
        <div className="text-center py-20 bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)]">
          <svg className="w-12 h-12 text-white/20 mb-4 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <p className="text-white/70 font-semibold text-lg">
            {t('cond_empty_title', lang)}
          </p>
          <p className="text-white/40 text-sm mt-1 max-w-sm mx-auto">
            {t('cond_empty_tenant_desc', lang)}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {reports.map((report) => {
            const showUploader =
              !isLinkedCorporateOccupantOnly &&
              canUploadConditionPhoto({
                status: report.status,
                createdById: report.createdBy.id,
                currentUserId: session.user.id,
              });
            const showChecklist =
              !isLinkedCorporateOccupantOnly &&
              canEditConditionChecklist({
                type: report.type,
                status: report.status,
                createdById: report.createdBy.id,
                currentUserId: session.user.id,
              });
            return (
              <div key={report.id} className="space-y-3">
                <ConditionReportCard
                  reportId={report.id}
                  type={report.type as 'MOVE_IN' | 'MOVE_OUT' | 'INSPECTION'}
                  status={report.status}
                  notes={report.notes}
                  correctionNote={report.correctionNote}
                  counterNote={report.counterNote}
                  electricityMeterKwh={report.electricityMeterKwh !== null ? Number(report.electricityMeterKwh) : null}
                  waterMeterM3={report.waterMeterM3 !== null ? Number(report.waterMeterM3) : null}
                  meterNotes={report.meterNotes}
                  createdAt={report.createdAt.toISOString()}
                  createdByName={report.createdBy.name}
                  createdByRole={report.createdBy.role}
                  createdById={report.createdBy.id}
                  reviewedAt={report.reviewedAt?.toISOString() ?? null}
                  reviewedById={report.reviewedById}
                  reviewedByName={report.reviewedBy?.name ?? null}
                  photos={report.photos.map((p) => ({
                    id: p.id,
                    room: p.room,
                    imageUrl: conditionPhotoFileHref(p.id),
                    caption: p.caption,
                    uploadedById: p.uploadedById,
                    capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
                    cameraModel: p.cameraModel,
                  }))}
                  checklistItems={report.checklistItems.map((i) => ({
                    area: i.area,
                    completionReason: i.completionReason,
                  }))}
                  currentUserId={session.user.id}
                  readOnly={isLinkedCorporateOccupantOnly}
                />
                {showUploader && <ConditionPhotoUploader reportId={report.id} />}
                {showChecklist && (
                  <ConditionChecklistEditor
                    reportId={report.id}
                    existingItems={report.checklistItems.map((i) => ({
                      area: i.area,
                      completionReason: i.completionReason as 'PHOTO_UPLOADED' | 'NO_ISSUE_OBSERVED' | 'NOT_APPLICABLE' | 'CANNOT_ACCESS',
                    }))}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
