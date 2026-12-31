import { getCachedSession } from '@/lib/serverSession';
import { redirect } from 'next/navigation';
import type { TenancyStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import PaginationNav from '@/components/ui/PaginationNav';
import { buildPaginationMeta, parsePageParam } from '@/lib/pagination';
import { statusLabel, t, tc, toLanguage } from '@/lib/i18n';
import {
  PILL_BASE,
  TENANCY_STATUS_PILL,
  formatCalendarDateUTC,
} from '@/lib/format';
import { formatRM } from '@/lib/money';

const VALID_STATUSES: readonly TenancyStatus[] = [
  'INVITED',
  'PENDING',
  'ACTIVE',
  'EXPIRED',
  'TERMINATED',
];

export default async function LandlordTenanciesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const session = await getCachedSession();
  if (!session || session.user.role !== 'LANDLORD') redirect('/login');
  const lang = toLanguage(session.user.language);

  const params = await searchParams;
  const safeStatus = VALID_STATUSES.find((s) => s === params.status) ?? null;
  const statusFilter = safeStatus ?? 'all';
  const requestedPage = parsePageParam(params.page);
  const pageSize = 20;

  const where = {
    room: { property: { landlordId: session.user.id } },
    ...(safeStatus ? { status: safeStatus } : {}),
  };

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
          property: { select: { address: true, city: true, state: true } },
        },
      },
      tenant: { select: { name: true, email: true } },
      agreement: { select: { status: true } },
    },
    orderBy: { createdAt: 'desc' },
    skip: pagination.skip,
    take: pagination.pageSize,
  });

  const statusTabs = [
    { value: 'all', label: t('payments_tab_all', lang) },
    ...VALID_STATUSES.map((s) => ({
      value: s,
      label: statusLabel('tenancy', s, lang),
    })),
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-white">{t('ten_list_title', lang)}</h1>
          <p className="text-sm text-white/50 mt-1">
            {tc('ten_list_count', total, lang)}{' '}
            {safeStatus
              ? t('ten_list_count_status', lang, {
                  status: statusLabel('tenancy', safeStatus, lang).toLowerCase(),
                })
              : t('ten_list_count_all', lang)}
          </p>
        </div>
        <Link
          href="/dashboard/landlord/properties"
          className="inline-flex items-center gap-2 bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 text-[#1C2740] text-sm font-semibold px-4 py-2.5 rounded-lg transition-opacity"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('ten_list_new_btn', lang)}
        </Link>
      </div>

      {/* Status filter pills */}
      <div className="mb-5 flex flex-wrap gap-2">
        {statusTabs.map((tab) => {
          const active = statusFilter === tab.value;
          const href =
            tab.value === 'all'
              ? '/dashboard/landlord/tenancies'
              : `/dashboard/landlord/tenancies?status=${tab.value}`;
          return (
            <Link
              key={tab.value}
              href={href}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-[#C49A3C] bg-[rgba(196,154,60,0.16)] text-[#E8B84B]'
                  : 'border-white/10 bg-[#1C2740] text-white/60 hover:border-white/25 hover:text-white'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {tenancies.length === 0 ? (
        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-12 text-center">
          <div className="w-12 h-12 rounded-full bg-white/8 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          </div>
          <p className="text-white/70 font-semibold text-base">
            {safeStatus ? t('ten_list_empty_filtered_title', lang) : t('ten_list_empty_all_title', lang)}
          </p>
          <p className="text-sm text-white/40 mt-1 mb-6">
            {safeStatus
              ? t('ten_list_empty_filtered_desc', lang)
              : t('ten_list_empty_all_desc', lang)}
          </p>
          <Link
            href={safeStatus ? '/dashboard/landlord/tenancies' : '/dashboard/landlord/properties'}
            className="inline-flex items-center gap-2 bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 text-[#1C2740] text-sm font-semibold px-4 py-2.5 rounded-lg transition-opacity"
          >
            {safeStatus ? t('ten_list_show_all', lang) : t('ten_list_go_properties', lang)}
          </Link>
        </div>
      ) : (
        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] divide-y divide-[rgba(255,255,255,0.05)]">
          {tenancies.map((tenancy) => {
            const start = formatCalendarDateUTC(tenancy.startDate, lang, {
              day: 'numeric', month: 'short', year: 'numeric',
            });
            const end = formatCalendarDateUTC(tenancy.endDate, lang, {
              day: 'numeric', month: 'short', year: 'numeric',
            });

            return (
              <div key={tenancy.id} className="flex items-center justify-between px-5 py-4 hover:bg-white/5 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-white text-sm truncate">
                    {tenancy.room.property.address}
                  </p>
                  <p className="text-xs text-white/40 mt-0.5">
                    {tenancy.room.property.city}, {tenancy.room.property.state}
                    {' · '}
                    <span className="text-white/50 font-medium">{tenancy.room.label}</span>
                  </p>
                  <p className="text-xs text-white/60 mt-1">{tenancy.tenant.name}</p>
                  <p className="text-xs text-white/40 mt-0.5">
                    {start} — {end}
                    {' · '}
                    {t('ten_list_per_mo', lang, { amount: formatRM(tenancy.monthlyRent) })}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2 ml-4 shrink-0">
                  <span className={TENANCY_STATUS_PILL[tenancy.status] ?? `${PILL_BASE} bg-white/8 text-white/50`}>
                    {statusLabel('tenancy', tenancy.status, lang)}
                  </span>
                  {tenancy.agreement ? (
                    <span className="text-xs text-white/40">
                      {t('agreement_label', lang)}{' '}
                      <span className="font-medium text-white/60">
                        {statusLabel('agreement', tenancy.agreement.status, lang)}
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs text-[#facc15] font-medium">{t('ten_list_no_agreement', lang)}</span>
                  )}
                  <Link
                    href={`/dashboard/landlord/tenancies/${tenancy.id}`}
                    className="text-xs text-[#C49A3C] hover:text-[#E8B84B] hover:underline font-medium"
                  >
                    {t('btn_view', lang)}
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationNav
        basePath="/dashboard/landlord/tenancies"
        params={safeStatus ? { status: safeStatus } : {}}
        page={pagination.page}
        totalPages={pagination.totalPages}
        total={pagination.total}
        itemLabel={t('ten_list_items_label', lang)}
        lang={lang}
      />
    </div>
  );
}
