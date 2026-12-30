// src/app/(dashboard)/dashboard/tenant/page.tsx
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { DashboardBanners } from '@/components/ui/DashboardBanners';
import PropertyCover from '@/components/ui/PropertyCover';
import { AttentionHero, PageHeader, SectionCard, StatCard } from '@/components/ui/RedesignPrimitives';
import { getDashboardAttention, getPropertyCover } from '@/lib/uiRedesign';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { linkedCorporateOccupantWhere } from '@/lib/corporate-tenancy-access';
import { localeFor, statusLabel, t, toLanguage, type Language } from '@/lib/i18n';

export default async function TenantDashboard() {
  const session = await getServerSession(authOptions);

  if (!session?.user) redirect('/login');
  if (session.user.role !== 'TENANT') redirect('/dashboard/landlord');
  const lang = toLanguage(session.user.language);
  const locale = localeFor(lang);

  const tenantId = session.user.id;

  const [
    tenancies,
    corporateOccupancies,
    pendingAgreementReviews,
    rejectedRentPayments,
    rejectedDeposits,
    unacknowledgedConditionReports,
  ] = await Promise.all([
    prisma.tenancy.findMany({
      where: { tenantId },
      include: {
        room: {
          include: {
            property: {
              include: {
                photos: {
                  select: { imageUrl: true, caption: true, order: true, createdAt: true },
                  orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
                  take: 1,
                },
                landlord: {
                  select: { id: true, name: true, email: true, phone: true },
                },
              },
            },
          },
        },
        agreement: { select: { id: true, status: true } },
        rentPayments: {
          orderBy: { dueDate: 'asc' },
          select: {
            id: true,
            dueDate: true,
            amount: true,
            status: true,
            rejectionReason: true,
          },
        },
        conditionReports: {
          select: { id: true, type: true, acknowledgedAt: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 3,
        },
      },
      orderBy: { createdAt: 'desc' },
    }),

    prisma.tenancy.findMany({
      where: {
        ...linkedCorporateOccupantWhere(tenantId),
        NOT: {
          OR: [{ tenantId }, { authorizedSignatoryUserId: tenantId }],
        },
      },
      select: {
        id: true,
        status: true,
        companyName: true,
        room: {
          select: {
            label: true,
            property: {
              select: {
                address: true,
                city: true,
                landlord: { select: { name: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),

    prisma.agreement.count({ where: { status: 'FINALIZED', tenancy: { tenantId } } }),
    prisma.rentPayment.count({
      where: { status: 'PENDING', rejectionReason: { not: null }, tenancy: { tenantId } },
    }),
    prisma.tenancy.count({
      where: { tenantId, depositStatus: 'REJECTED', status: { in: ['PENDING', 'ACTIVE'] } },
    }),
    prisma.conditionReport.count({
      where: {
        tenancy: { tenantId },
        OR: [
          {
            status: { in: ['SUBMITTED', 'PENDING_REVIEW'] },
            createdBy: { role: 'LANDLORD' },
          },
          {
            status: 'COUNTER_EVIDENCE_ADDED',
            AND: [
              { reviewedById: { not: null } },
              { reviewedById: { not: tenantId } },
            ],
          },
        ],
      },
    }),
  ]);

  const rejectedPayments = rejectedRentPayments + rejectedDeposits;

  const activeTenancies = tenancies.filter((t) => t.status === 'ACTIVE');
  const pendingTenancies = tenancies.filter((t) => ['INVITED', 'PENDING'].includes(t.status));

  const nextPayment = activeTenancies
    .flatMap((t) => t.rentPayments)
    .filter((p) => p.status === 'PENDING')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())[0];

  const attention = getDashboardAttention({
    role: 'TENANT',
    pendingPaymentVerifications: rejectedPayments,
    pendingAgreementReviews,
    unacknowledgedConditionReports,
  }, lang);
  const primaryTenantHref =
    pendingAgreementReviews > 0
      ? '/dashboard/tenant/tenancy'
      : rejectedPayments > 0
      ? '/dashboard/tenant/payments'
      : unacknowledgedConditionReports > 0
      ? '/dashboard/tenant/conditions'
      : '/dashboard/tenant/tenancy';
  const pendingActions =
    pendingTenancies.length + pendingAgreementReviews + rejectedPayments + unacknowledgedConditionReports;

  return (
    <div>
      <PageHeader
        eyebrow={t('tenant_dashboard_eyebrow', lang)}
        title={t('dashboard_welcome', lang, { name: session.user.name ?? '' })}
        description={t('tenant_dashboard_desc', lang)}
      />

      <DashboardBanners
        lang={lang}
        role="TENANT"
        pendingAgreementReviews={pendingAgreementReviews}
        rejectedPayments={rejectedPayments}
        unacknowledgedConditionReports={unacknowledgedConditionReports}
      />

      <AttentionHero
        title={attention.title}
        description={attention.description}
        actionLabel={attention.actionLabel}
        href={primaryTenantHref}
        secondary={
          <div className="space-y-2 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#C49A3C]">{t('queue_current', lang)}</p>
            <QueueMetric href="/dashboard/tenant/tenancy" label={t('queue_pending_invitations', lang)} value={pendingTenancies.length} />
            <QueueMetric href="/dashboard/tenant/tenancy" label={t('queue_agreement_reviews', lang)} value={pendingAgreementReviews} />
            <QueueMetric href="/dashboard/tenant/payments" label={t('queue_payment_followups', lang)} value={rejectedPayments} />
            <QueueMetric href="/dashboard/tenant/conditions" label={t('queue_condition_reports', lang)} value={unacknowledgedConditionReports} />
          </div>
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatCard label={t('stat_active_tenancies', lang)} value={activeTenancies.length} tone="blue" />
        <StatCard label={t('stat_pending_actions', lang)} value={pendingActions} tone={pendingActions > 0 ? 'amber' : 'default'} />
        <StatCard
          label={t('stat_next_payment', lang)}
          value={
            nextPayment
              ? `RM ${Number(nextPayment.amount).toLocaleString('en-MY', { minimumFractionDigits: 2 })}`
              : '-'
          }
          detail={
            nextPayment
              ? t('stat_due_on', lang, {
                  date: new Date(nextPayment.dueDate).toLocaleDateString(locale, { timeZone: 'Asia/Kuala_Lumpur' }),
                })
              : t('stat_no_rent_due', lang)
          }
          tone={nextPayment ? 'green' : 'default'}
        />
      </div>

      {pendingTenancies.length > 0 && (
        <div className="mb-8">
          <SectionCard title={t('section_pending_invitations', lang)}>
            <div className="divide-y divide-[rgba(255,255,255,0.05)]">
              {pendingTenancies.map((tenancy) => (
                <div key={tenancy.id} className="flex items-center justify-between px-5 py-3.5 transition-colors hover:bg-white/5">
                  <div>
                    <p className="text-sm font-medium text-white">{tenancy.room.property.address}</p>
                    <p className="mt-0.5 text-xs text-white/40">
                      {tenancy.room.property.city} &middot; {tenancy.room.label} &middot; {t('landlord_named', lang, { name: tenancy.room.property.landlord.name })}
                    </p>
                  </div>
                  <div className="ml-4 flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-[rgba(250,204,21,0.12)] px-2.5 py-0.5 text-xs font-medium text-[#facc15] border border-[rgba(250,204,21,0.3)]">
                      {statusLabel('tenancy', tenancy.status, lang)}
                    </span>
                    <Link href={tenantTenancyHref(tenancy.id)} className="text-xs text-[#C49A3C] hover:text-[#E8B84B]">
                      {t('btn_view', lang)}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      )}

      {activeTenancies.length > 0 ? (
        <section className="mb-8">
          <h2 className="mb-4 font-serif text-lg font-semibold text-white">{t('section_active_tenancies', lang)}</h2>
          <div className="space-y-4">
            {activeTenancies.map((tenancy) => (
              <ActiveTenancyCard key={tenancy.id} tenancy={tenancy} lang={lang} />
            ))}
          </div>
        </section>
      ) : (
        tenancies.length === 0 && corporateOccupancies.length === 0 && (
          <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-12 text-center">
            <p className="text-sm text-white/40">
              {t('tenant_no_tenancies', lang)}
            </p>
          </div>
        )
      )}

      {corporateOccupancies.length > 0 && (
        <div className="mb-8">
          <SectionCard title={t('corp_readonly_section_title', lang)}>
            <div className="divide-y divide-[rgba(255,255,255,0.05)]">
              {corporateOccupancies.map((occ) => (
                <div key={occ.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-white/5">
                  <div>
                    <p className="text-sm font-medium text-white">{occ.room.property.address}</p>
                    <p className="mt-0.5 text-xs text-white/40">
                      {occ.room.property.city} &middot; {occ.room.label}
                      {occ.companyName ? ` · ${occ.companyName}` : ''} &middot; {t('landlord_named', lang, { name: occ.room.property.landlord.name })}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full border border-[rgba(196,154,60,0.3)] bg-[rgba(196,154,60,0.1)] px-2.5 py-0.5 text-[11px] font-semibold text-[#E8B84B]">
                      {t('corp_readonly_badge', lang)}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-white/70">
                      {statusLabel('tenancy', occ.status, lang)}
                    </span>
                    <Link href={tenantTenancyHref(occ.id)} className="text-xs font-medium text-[#C49A3C] hover:text-[#E8B84B]">
                      {t('btn_view', lang)}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}

const PILL_BASE = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium';

const AGREEMENT_PILL: Record<string, string> = {
  DRAFT: `${PILL_BASE} bg-white/5 text-white/30 border border-white/10`,
  FINALIZED: `${PILL_BASE} bg-[rgba(74,222,128,0.12)] text-[#4ade80] border border-[rgba(74,222,128,0.3)]`,
  NEGOTIATING: `${PILL_BASE} bg-[rgba(196,154,60,0.12)] text-[#C49A3C] border border-[rgba(196,154,60,0.3)]`,
  PENDING_SIGNATURE_PROOF: `${PILL_BASE} bg-[rgba(250,204,21,0.12)] text-[#facc15] border border-[rgba(250,204,21,0.3)]`,
  SIGNED: `${PILL_BASE} bg-[rgba(74,222,128,0.12)] text-[#4ade80] border border-[rgba(74,222,128,0.3)]`,
};

function QueueMetric({ href, label, value }: { href: string; label: string; value: number }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 transition-colors hover:bg-white/8"
    >
      <span className="font-medium text-white/70">{label}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
          value > 0 ? 'bg-[#C49A3C] text-[#1C2740]' : 'bg-white/10 text-white/30'
        }`}
      >
        {value}
      </span>
    </Link>
  );
}

function ActiveTenancyCard({ tenancy, lang }: { tenancy: ActiveTenancyType; lang: Language }) {
  const locale = localeFor(lang);
  const agreementStatus = tenancy.agreement?.status;
  const cover = getPropertyCover(tenancy.room.property.photos ?? []);

  const nextPayment = tenancy.rentPayments
    .filter((p) => p.status === 'PENDING')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())[0];

  const hasRejectedPayment = tenancy.rentPayments.some(
    (p) => p.status === 'PENDING' && p.rejectionReason,
  );

  return (
    <div className="overflow-hidden rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-4">
      <div className="grid gap-5 sm:grid-cols-[13rem_1fr]">
        <PropertyCover
          address={tenancy.room.property.address}
          imageUrl={cover?.imageUrl}
          caption={cover?.caption}
          className="rounded-xl"
          heightClassName="h-36 sm:h-full"
        />
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-white">{tenancy.room.property.address}</p>
              <p className="mt-0.5 text-sm text-white/50">
                {tenancy.room.property.city} &middot; {tenancy.room.label}
              </p>
              <p className="mt-0.5 text-xs text-white/30">
                {t('landlord_named', lang, { name: tenancy.room.property.landlord.name })}
              </p>
            </div>
            <Link href={tenantTenancyHref(tenancy.id)} className="shrink-0 text-sm text-[#C49A3C] hover:text-[#E8B84B]">
              {t('view_details', lang)}
            </Link>
          </div>

          {agreementStatus && (
            <div className="mt-4 flex items-center gap-3">
              <span className="text-xs text-white/40">{t('agreement_label', lang)}</span>
              <span className={AGREEMENT_PILL[agreementStatus] ?? `${PILL_BASE} bg-white/5 text-white/30`}>
                {statusLabel('agreement', agreementStatus, lang)}
              </span>
              {agreementStatus === 'FINALIZED' && (
                <Link href={tenantTenancyHref(tenancy.id)} className="text-xs font-medium text-[#C49A3C] hover:text-[#E8B84B]">
                  {t('review_and_sign', lang)}
                </Link>
              )}
            </div>
          )}

          {nextPayment && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="text-xs text-white/40">{t('next_payment_label', lang)}</span>
              <span className="text-xs font-medium text-white">
                RM {Number(nextPayment.amount).toLocaleString('en-MY', { minimumFractionDigits: 2 })}
              </span>
              <span className="text-xs text-white/30">
                {t('due_on_lower', lang, {
                  date: new Date(nextPayment.dueDate).toLocaleDateString(locale, { timeZone: 'Asia/Kuala_Lumpur' }),
                })}
              </span>
              {hasRejectedPayment && (
                <span className="inline-flex items-center rounded-full bg-[rgba(248,113,113,0.12)] px-2.5 py-0.5 text-xs font-medium text-[#f87171] border border-[rgba(248,113,113,0.3)]">
                  {t('proof_rejected', lang)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

type ActiveTenancyType = {
  id: string;
  status: string;
  room: {
    label: string;
    property: {
      address: string;
      city: string;
      photos: { imageUrl: string; caption: string | null; order: number | null; createdAt: Date }[];
      landlord: { id: string; name: string; email: string; phone: string | null };
    };
  };
  agreement: { id: string; status: string } | null;
  rentPayments: {
    id: string;
    dueDate: Date;
    amount: unknown;
    status: string;
    rejectionReason: string | null;
  }[];
  conditionReports: { id: string; type: string; acknowledgedAt: Date | null; createdAt: Date }[];
};
