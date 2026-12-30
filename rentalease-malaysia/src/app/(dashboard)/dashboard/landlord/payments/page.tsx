import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import PaymentVerificationCard from '@/components/ui/PaymentVerificationCard';
import DepositVerificationCard from '@/components/ui/DepositVerificationCard';
import LateFeeWaiveButton from '@/components/ui/LateFeeWaiveButton';
import PaginationNav from '@/components/ui/PaginationNav';
import { PageHeader, StatCard, SectionCard } from '@/components/ui/RedesignPrimitives';
import { getRentPaymentStatusForTenancyLifecycle } from '@/lib/tenancyLifecycle';
import { isPaymentOverdueInMalaysia } from '@/lib/malaysiaTime';
import { calculateRentLatePenalty } from '@/lib/latePenalty';
import { depositProofFileHref, isPdfAssetUrl, paymentProofFileHref } from '@/lib/privateFiles';
import { buildPaginationMeta, parsePageParam } from '@/lib/pagination';
import { localeFor, t, toLanguage } from '@/lib/i18n';

const PAGE_SIZE = 20;

export default async function LandlordPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; year?: string; tab?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'LANDLORD') redirect('/login');
  const lang = toLanguage(session.user.language);

  const params = await searchParams;
  const rawYear = params.year?.trim() ?? 'all';
  const selectedYear = /^\d{4}$/.test(rawYear) ? rawYear : 'all';
  const rawTab = (params.tab?.trim() ?? 'all').toLowerCase();
  const activeTab = ['all', 'review', 'pending', 'settled'].includes(rawTab)
    ? rawTab
    : 'all';
  const requestedPage = parsePageParam(params.page);

  const [allPaymentsRaw, allDepositTenancies] = await Promise.all([
    prisma.rentPayment.findMany({
      where: {
        tenancy: { room: { property: { landlordId: session.user.id } } },
      },
      include: {
        proofs: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, imageUrl: true, createdAt: true },
        },
        tenancy: {
          include: {
            room: {
              include: {
                property: { select: { address: true, city: true } },
              },
            },
            tenant: { select: { name: true, email: true } },
            agreementPreferences: {
              select: {
                gracePeriodDays: true,
                latePenaltyType: true,
                latePenaltyAmount: true,
              },
            },
          },
        },
      },
      orderBy: { dueDate: 'asc' },
    }),

    prisma.tenancy.findMany({
      where: {
        room: { property: { landlordId: session.user.id } },
        status: { in: ['INVITED', 'PENDING', 'ACTIVE', 'EXPIRED', 'TERMINATED'] },
        depositAmount: { gt: 0 },
        NOT: { depositStatus: 'PENDING' },
      },
      include: {
        depositProofs: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, imageUrl: true, createdAt: true },
        },
        room: {
          include: {
            property: { select: { address: true, city: true } },
          },
        },
        tenant: { select: { name: true, email: true } },
      },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);

  const availableYears = Array.from(
    new Set(allPaymentsRaw.map((p) => String(new Date(p.dueDate).getUTCFullYear()))),
  ).sort((a, b) => Number(b) - Number(a));

  const allPayments =
    selectedYear === 'all'
      ? allPaymentsRaw
      : allPaymentsRaw.filter(
          (p) => String(new Date(p.dueDate).getUTCFullYear()) === selectedYear,
        );

  const formatDate = (date: Date) =>
    new Date(date).toLocaleDateString(localeFor(lang), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

  const formatRM = (amount: unknown) =>
    `RM ${Number(amount).toLocaleString('en-MY', { minimumFractionDigits: 2 })}`;

  const today = new Date();
  const getPaymentDisplayStatus = (payment: (typeof allPayments)[number]) =>
    getRentPaymentStatusForTenancyLifecycle({
      paymentStatus: payment.status,
      dueDate: payment.dueDate,
      tenancyStatus: payment.tenancy.status,
      terminatedAt: payment.tenancy.terminatedAt,
    });

  const underReview = allPayments.filter((p) => p.status === 'UNDER_REVIEW');
  const pending = allPayments.filter((p) => {
    const status = getPaymentDisplayStatus(p);
    return status === 'PENDING' || status === 'LATE';
  });
  const paid = allPayments.filter((p) => getPaymentDisplayStatus(p) === 'PAID');
  const waived = allPayments.filter((p) => getPaymentDisplayStatus(p) === 'WAIVED');
  const settled = [...paid, ...waived];
  const overdue = pending.filter((p) =>
    isPaymentOverdueInMalaysia(p.dueDate, 0, today),
  );

  const collectedTotal = paid.reduce((sum, p) => sum + Number(p.amount), 0);
  const outstandingTotal = [...pending, ...underReview].reduce(
    (sum, p) => sum + Number(p.amount),
    0,
  );

  const filteredPayments =
    activeTab === 'review'
      ? underReview
      : activeTab === 'pending'
        ? pending
        : activeTab === 'settled'
          ? settled
          : [...underReview, ...pending, ...settled];

  const meta = buildPaginationMeta({
    total: filteredPayments.length,
    page: requestedPage,
    pageSize: PAGE_SIZE,
  });
  const pageStart = (meta.page - 1) * meta.pageSize;
  const pagedPayments = filteredPayments.slice(pageStart, pageStart + meta.pageSize);

  const pagedUnderReview = pagedPayments.filter((p) => p.status === 'UNDER_REVIEW');
  const pagedPending = pagedPayments.filter((p) => {
    const status = getPaymentDisplayStatus(p);
    return status === 'PENDING' || status === 'LATE';
  });
  const pagedSettled = pagedPayments.filter((p) => {
    const status = getPaymentDisplayStatus(p);
    return status === 'PAID' || status === 'WAIVED';
  });

  const depositsUnderReview = allDepositTenancies.filter(
    (item) => item.depositStatus === 'UNDER_REVIEW',
  );
  const depositsConfirmed = allDepositTenancies.filter(
    (item) => item.depositStatus === 'PAID',
  );
  const depositsRejected = allDepositTenancies.filter(
    (item) => item.depositStatus === 'REJECTED',
  );

  const totalAwaiting = underReview.length + depositsUnderReview.length;

  const buildFilterHref = (next: { year?: string; tab?: string; page?: string }) => {
    const sp = new URLSearchParams();
    const yr = next.year ?? selectedYear;
    const tb = next.tab ?? activeTab;
    if (yr !== 'all') sp.set('year', yr);
    if (tb !== 'all') sp.set('tab', tb);
    if (next.page && next.page !== '1') sp.set('page', next.page);
    const qs = sp.toString();
    return `/dashboard/landlord/payments${qs ? `?${qs}` : ''}`;
  };

  const exportStatus =
    activeTab === 'review'
      ? 'UNDER_REVIEW'
      : activeTab === 'pending'
        ? 'PENDING'
        : activeTab === 'settled'
          ? 'PAID'
          : 'ALL';
  const exportHref = `/api/landlord/payments/export?year=${encodeURIComponent(selectedYear)}&status=${encodeURIComponent(exportStatus)}`;

  return (
    <div>
      <PageHeader
        eyebrow={t('payments_eyebrow_landlord', lang)}
        title={t('payments_title', lang)}
        description={t('payments_desc_landlord', lang)}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {totalAwaiting > 0 && (
              <span className="rounded-full bg-[rgba(251,191,36,0.2)] px-2.5 py-1 text-xs font-bold text-[#facc15]">
                {t('payments_awaiting_review_badge', lang, { count: totalAwaiting })}
              </span>
            )}
            <a
              href={exportHref}
              download
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-3.5 py-2 text-xs font-bold text-[#1C2740] hover:opacity-90 transition-opacity"
            >
              {t('payments_export_csv', lang)}
            </a>
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label={t('payments_stat_rent_total', lang)} value={allPayments.length} />
        <StatCard label={t('payments_stat_under_review', lang)} value={underReview.length} tone="amber" />
        <StatCard label={t('payments_stat_overdue', lang)} value={overdue.length} tone={overdue.length > 0 ? 'red' : 'default'} />
        <StatCard
          label={t('payments_stat_confirmed', lang)}
          value={paid.length}
          detail={waived.length > 0 ? `${waived.length} ${t('payments_stat_waived', lang).toLowerCase()}` : undefined}
          tone="green"
        />
      </div>

      {/* LHDN Income Summary & Filter Controls */}
      <div className="mb-6 rounded-xl border border-[rgba(196,154,60,0.18)] bg-[#1C2740] p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-5 text-xs">
            <div>
              <span className="text-white/45">{t('payments_collected_total', lang)}:</span>{' '}
              <span className="font-bold text-[#4ade80]">{formatRM(collectedTotal)}</span>
            </div>
            <div>
              <span className="text-white/45">{t('payments_outstanding_total', lang)}:</span>{' '}
              <span className="font-bold text-[#E8B84B]">{formatRM(outstandingTotal)}</span>
            </div>
          </div>

          {availableYears.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={buildFilterHref({ year: 'all', page: '1' })}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  selectedYear === 'all'
                    ? 'bg-[rgba(196,154,60,0.2)] text-[#E8B84B] border border-[rgba(196,154,60,0.4)]'
                    : 'bg-white/5 text-white/60 hover:text-white border border-white/10'
                }`}
              >
                {t('payments_year_all', lang)}
              </Link>
              {availableYears.map((yr) => (
                <Link
                  key={yr}
                  href={buildFilterHref({ year: yr, page: '1' })}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    selectedYear === yr
                      ? 'bg-[rgba(196,154,60,0.2)] text-[#E8B84B] border border-[rgba(196,154,60,0.4)]'
                      : 'bg-white/5 text-white/60 hover:text-white border border-white/10'
                  }`}
                >
                  {yr}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
          {[
            { key: 'all', label: t('payments_tab_all', lang), count: allPayments.length },
            { key: 'review', label: t('payments_tab_review', lang), count: underReview.length },
            { key: 'pending', label: t('payments_tab_pending', lang), count: pending.length },
            { key: 'settled', label: t('payments_tab_settled', lang), count: settled.length },
          ].map((tab) => (
            <Link
              key={tab.key}
              href={buildFilterHref({ tab: tab.key, page: '1' })}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-[#C49A3C] text-[#1C2740] font-bold'
                  : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
              }`}
            >
              {tab.label} ({tab.count})
            </Link>
          ))}
        </div>
      </div>

      {/* ── Security Deposits ────────────────────────────────────────────────── */}
      {allDepositTenancies.length > 0 && activeTab === 'all' && meta.page === 1 && (
        <SectionCard title={t('payments_security_deposits', lang)} className="mb-8">
          <div className="space-y-4">
            {depositsUnderReview.map((dep) => (
              <DepositRow key={dep.id} tenancy={dep} formatRM={formatRM}>
                <DepositVerificationCard
                  tenancyId={dep.id}
                  depositAmount={formatRM(dep.depositAmount)}
                  depositAmountNumber={Number(dep.depositAmount)}
                  depositStatus={dep.depositStatus}
                  proofs={dep.depositProofs.map((proof) => ({
                    id: proof.id,
                    imageUrl: depositProofFileHref(proof.id),
                    isPdf: isPdfAssetUrl(proof.imageUrl),
                    createdAt: proof.createdAt,
                  }))}
                  rejectionReason={dep.depositRejectionReason}
                />
              </DepositRow>
            ))}

            {depositsRejected.map((dep) => (
              <DepositRow key={dep.id} tenancy={dep} formatRM={formatRM}>
                <div className="mt-4 border-t border-[rgba(196,154,60,0.12)] pt-4">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[rgba(248,113,113,0.12)] text-[#f87171] ring-1 ring-[rgba(248,113,113,0.3)] ring-inset">
                    Rejected — awaiting re-upload from tenant
                  </span>
                  {dep.depositRejectionReason && (
                    <p className="text-xs text-white/40 mt-1.5">
                      Reason: {dep.depositRejectionReason}
                    </p>
                  )}
                </div>
              </DepositRow>
            ))}

            {depositsConfirmed.map((dep) => (
              <DepositRow key={dep.id} tenancy={dep} formatRM={formatRM}>
                <div className="mt-4 border-t border-[rgba(196,154,60,0.12)] pt-4 flex items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[rgba(74,222,128,0.12)] text-[#4ade80] ring-1 ring-[rgba(74,222,128,0.3)] ring-inset">
                    Confirmed
                  </span>
                  {dep.depositProofs.length > 0 && (
                    <a
                      href={depositProofFileHref(dep.depositProofs[0].id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[#C49A3C] hover:underline"
                    >
                      View proof
                    </a>
                  )}
                </div>
              </DepositRow>
            ))}
          </div>
        </SectionCard>
      )}

      {filteredPayments.length === 0 && (activeTab !== 'all' || allDepositTenancies.length === 0) && (
        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-12 text-center">
          <p className="text-white/70 font-semibold">No payments match this filter</p>
          <p className="text-sm text-white/40 mt-1">
            Try switching the year or status tab above.
          </p>
        </div>
      )}

      {/* ── Rent: Awaiting Review ────────────────────────────────────────────── */}
      {pagedUnderReview.length > 0 && (
        <SectionCard title="Rent — Awaiting Review" className="mb-8">
          <div className="space-y-4">
            {pagedUnderReview.map((payment) => {
              const penalty = calculateRentLatePenalty({
                dueDate: payment.dueDate,
                monthlyRent: Number(payment.amount),
                status: payment.status,
                gracePeriodDays: payment.tenancy.agreementPreferences?.gracePeriodDays,
                latePenaltyType: payment.tenancy.agreementPreferences?.latePenaltyType,
                latePenaltyAmount:
                  payment.tenancy.agreementPreferences?.latePenaltyAmount !== null &&
                  payment.tenancy.agreementPreferences?.latePenaltyAmount !== undefined
                    ? Number(payment.tenancy.agreementPreferences.latePenaltyAmount)
                    : null,
                lateFeeWaivedAt: payment.lateFeeWaivedAt,
                now: today,
              });
              return (
                <PaymentRow key={payment.id} payment={payment} formatRM={formatRM}>
                  {penalty.rawFee > 0 && (
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className={penalty.waived ? 'text-[#4ade80]' : 'text-[#f87171]'}>
                        {penalty.waived
                          ? t('late_fee_waived', lang)
                          : `${t('late_fee_accrued', lang)}: ${formatRM(penalty.effectiveFee)} · ${t('late_fee_total_due', lang)}: ${formatRM(penalty.totalPayable)}`}
                      </span>
                      <LateFeeWaiveButton paymentId={payment.id} isWaived={penalty.waived} />
                    </div>
                  )}
                  <PaymentVerificationCard
                    paymentId={payment.id}
                    dueDate={formatDate(payment.dueDate)}
                    amount={formatRM(payment.amount)}
                    status={payment.status}
                    proofs={payment.proofs.map((proof) => ({
                      id: proof.id,
                      imageUrl: paymentProofFileHref(proof.id),
                      isPdf: isPdfAssetUrl(proof.imageUrl),
                      createdAt: proof.createdAt,
                    }))}
                  />
                </PaymentRow>
              );
            })}
          </div>
        </SectionCard>
      )}

      {/* ── Rent: Pending / Overdue ──────────────────────────────────────────── */}
      {pagedPending.length > 0 && (
        <SectionCard title="Rent — Pending" className="mb-8">
          <div className="space-y-4">
            {pagedPending.map((payment) => {
              const isOverdue = isPaymentOverdueInMalaysia(payment.dueDate, 0, today);
              const penalty = calculateRentLatePenalty({
                dueDate: payment.dueDate,
                monthlyRent: Number(payment.amount),
                status: payment.status,
                gracePeriodDays: payment.tenancy.agreementPreferences?.gracePeriodDays,
                latePenaltyType: payment.tenancy.agreementPreferences?.latePenaltyType,
                latePenaltyAmount:
                  payment.tenancy.agreementPreferences?.latePenaltyAmount !== null &&
                  payment.tenancy.agreementPreferences?.latePenaltyAmount !== undefined
                    ? Number(payment.tenancy.agreementPreferences.latePenaltyAmount)
                    : null,
                lateFeeWaivedAt: payment.lateFeeWaivedAt,
                now: today,
              });
              return (
                <PaymentRow key={payment.id} payment={payment} formatRM={formatRM}>
                  <div className="mt-2 flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ring-1 ring-inset ${
                        isOverdue
                          ? 'bg-[rgba(248,113,113,0.12)] text-[#f87171] ring-[rgba(248,113,113,0.3)]'
                          : 'bg-white/8 text-white/50 ring-[rgba(196,154,60,0.15)]'
                      }`}
                    >
                      {isOverdue ? 'Overdue' : 'Pending'}
                    </span>
                    <span className="text-xs text-white/40">
                      Due {formatDate(payment.dueDate)}
                    </span>
                    {penalty.inGracePeriod && penalty.policySummary && (
                      <span className="text-[11px] text-[#facc15]">
                        {t('late_fee_grace', lang)} · {penalty.policySummary}
                      </span>
                    )}
                    {penalty.rawFee > 0 && (
                      <>
                        <span className={`text-xs font-medium ${penalty.waived ? 'text-[#4ade80]' : 'text-[#f87171]'}`}>
                          {penalty.waived
                            ? t('late_fee_waived', lang)
                            : `${t('late_fee_accrued', lang)}: ${formatRM(penalty.effectiveFee)} (${t('late_fee_total_due', lang)}: ${formatRM(penalty.totalPayable)})`}
                        </span>
                        <LateFeeWaiveButton paymentId={payment.id} isWaived={penalty.waived} />
                      </>
                    )}
                  </div>
                </PaymentRow>
              );
            })}
          </div>
        </SectionCard>
      )}

      {/* ── Rent: Paid / Waived ──────────────────────────────────────────────── */}
      {pagedSettled.length > 0 && (
        <SectionCard title="Rent — Paid / Waived" className="mb-8">
          <div className="space-y-4">
            {pagedSettled.map((payment) => {
              const displayStatus = getPaymentDisplayStatus(payment);
              const isWaived = displayStatus === 'WAIVED';
              return (
                <PaymentRow key={payment.id} payment={payment} formatRM={formatRM}>
                  <div className="mt-2 flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ring-1 ring-inset ${
                        isWaived
                          ? 'bg-white/8 text-white/50 ring-[rgba(196,154,60,0.15)]'
                          : 'bg-[rgba(74,222,128,0.12)] text-[#4ade80] ring-[rgba(74,222,128,0.3)]'
                      }`}
                    >
                      {isWaived ? t('payments_stat_waived', lang) : t('payments_stat_paid', lang)}
                    </span>
                    <span className="text-xs text-white/40">
                      Due {formatDate(payment.dueDate)}
                    </span>
                    {payment.proofs.length > 0 && (
                      <a
                        href={paymentProofFileHref(payment.proofs[0].id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-[#C49A3C] hover:underline"
                      >
                        View proof
                      </a>
                    )}
                    {!isWaived && (
                      <a
                        href={`/api/payments/${encodeURIComponent(payment.id)}/receipt`}
                        download
                        className="rounded-md border border-[rgba(196,154,60,0.3)] bg-[rgba(196,154,60,0.08)] px-2.5 py-1 text-[11px] font-semibold text-[#E8B84B] hover:bg-[rgba(196,154,60,0.18)] transition-colors"
                      >
                        {t('payments_receipt_short', lang)}
                      </a>
                    )}
                  </div>
                </PaymentRow>
              );
            })}
          </div>
        </SectionCard>
      )}

      <PaginationNav
        basePath="/dashboard/landlord/payments"
        params={{
          ...(selectedYear !== 'all' ? { year: selectedYear } : {}),
          ...(activeTab !== 'all' ? { tab: activeTab } : {}),
        }}
        page={meta.page}
        totalPages={meta.totalPages}
        total={meta.total}
        itemLabel="payments"
        lang={lang}
      />
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

type PaymentWithRelations = {
  id: string;
  dueDate: Date;
  amount: unknown;
  status: string;
  proofs: { id: string; imageUrl: string; createdAt: Date }[];
  tenancy: {
    id: string;
    room: {
      label: string;
      property: { address: string; city: string };
    };
    tenant: { name: string; email: string };
  };
};

function PaymentRow({
  payment,
  formatRM,
  children,
}: {
  payment: PaymentWithRelations;
  formatRM: (a: unknown) => string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-sm font-semibold text-white">
            {payment.tenancy.room.property.address},{' '}
            {payment.tenancy.room.property.city}
          </p>
          <p className="text-xs text-white/40 mt-0.5">
            Room: {payment.tenancy.room.label} · Tenant:{' '}
            {payment.tenancy.tenant.name} · {formatRM(payment.amount)}
          </p>
        </div>
        <Link
          href={`/dashboard/landlord/tenancies/${payment.tenancy.id}`}
          className="text-xs text-[#C49A3C] hover:underline flex-shrink-0 ml-4"
        >
          View tenancy →
        </Link>
      </div>
      {children}
    </div>
  );
}

type DepositTenancy = {
  id: string;
  depositAmount: unknown;
  depositStatus: string;
  depositRejectionReason: string | null;
  depositProofs: { id: string; imageUrl: string; createdAt: Date }[];
  room: {
    label: string;
    property: { address: string; city: string };
  };
  tenant: { name: string; email: string };
};

function DepositRow({
  tenancy,
  formatRM,
  children,
}: {
  tenancy: DepositTenancy;
  formatRM: (a: unknown) => string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-semibold text-white">
            {tenancy.room.property.address}, {tenancy.room.property.city}
          </p>
          <p className="text-xs text-white/40 mt-0.5">
            Room: {tenancy.room.label} · Tenant: {tenancy.tenant.name} ·{' '}
            {formatRM(tenancy.depositAmount)}
          </p>
        </div>
        <Link
          href={`/dashboard/landlord/tenancies/${tenancy.id}`}
          className="text-xs text-[#C49A3C] hover:underline flex-shrink-0 ml-4"
        >
          View tenancy →
        </Link>
      </div>
      {children}
    </div>
  );
}
