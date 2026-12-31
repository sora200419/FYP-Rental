import { redirect } from 'next/navigation';
import { getCachedSession } from '@/lib/serverSession';
import { prisma } from '@/lib/prisma';
import { PageHeader, StatCard } from '@/components/ui/RedesignPrimitives';
import { AdminNav } from '@/components/ui/AdminTabBar';
import RevokeButton from '@/components/ui/RevokeButton';
import SuspendButton from '@/components/ui/SuspendButton';
import DeleteUserButton from '@/components/ui/DeleteUserButton';
import PaginationNav from '@/components/ui/PaginationNav';
import { buildPaginationMeta, parsePageParam } from '@/lib/pagination';
import { formatDateMY } from '@/lib/format';
import { t, toLanguage, type Language } from '@/lib/i18n';

function getKycBadge(isVerified: boolean, kycStatus: string | null, lang: Language) {
  if (isVerified) return { label: t('adm_btn_verified', lang), cls: 'bg-[rgba(74,222,128,0.12)] text-[#4ade80]' };
  if (kycStatus === 'PENDING') return { label: t('adm_users_kyc_pending', lang), cls: 'bg-[rgba(250,204,21,0.12)] text-[#facc15]' };
  if (kycStatus === 'REJECTED') return { label: t('adm_btn_rejected', lang), cls: 'bg-[rgba(248,113,113,0.12)] text-[#f87171]' };
  return { label: t('adm_users_kyc_unverified', lang), cls: 'bg-white/8 text-white/50' };
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string }>;
}) {
  const session = await getCachedSession();
  if (!session || session.user.role !== 'ADMIN') redirect('/dashboard/admin');
  const lang = toLanguage(session.user.language);

  const params = await searchParams;
  const q = params.q?.trim() ?? '';
  const roleFilter = params.role ?? 'all';
  const safeRole = (['LANDLORD', 'TENANT'] as const).find((r) => r === params.role) ?? null;
  const statusFilter = params.status ?? 'all';
  const requestedPage = parsePageParam(params.page);
  const pageSize = 20;

  const where = {
    role: safeRole ?? { not: 'ADMIN' as const },
    ...(statusFilter === 'deleted'
      ? { deletedAt: { not: null } }
      : {
          deletedAt: null,
          ...(statusFilter === 'suspended' && { isSuspended: true }),
          ...(statusFilter === 'active' && { isSuspended: false }),
        }),
    ...(q && {
      OR: [
        { name: { contains: q, mode: 'insensitive' as const } },
        { email: { contains: q, mode: 'insensitive' as const } },
      ],
    }),
  };

  const userSelect = {
    id: true,
    name: true,
    email: true,
    role: true,
    isVerified: true,
    isSuspended: true,
    deletedAt: true,
    deletedReason: true,
    createdAt: true,
    kycSubmission: { select: { status: true } },
    _count: {
      select: {
        ownedProperties: { where: { isVerified: true } },
        tenancies: {
          where: { status: { in: ['INVITED', 'PENDING', 'ACTIVE', 'EXPIRED', 'TERMINATED'] as ('INVITED' | 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'TERMINATED')[] } },
        },
      },
    },
  };

  // Single groupBy replaces 4 separate COUNT(*) queries; _count avoids loading full child ID arrays.
  const [filteredTotal, roleGroups, firstPageUsers] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.groupBy({
      by: ['role', 'isSuspended'],
      where: { role: { not: 'ADMIN' }, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.user.findMany({
      where,
      select: userSelect,
      orderBy: { createdAt: 'desc' },
      skip: (Math.max(1, requestedPage) - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  let totalCount = 0;
  let suspendedCount = 0;
  let landlordCount = 0;
  let tenantCount = 0;
  for (const g of roleGroups) {
    const c = g._count._all;
    totalCount += c;
    if (g.isSuspended) suspendedCount += c;
    if (g.role === 'LANDLORD') landlordCount += c;
    if (g.role === 'TENANT') tenantCount += c;
  }

  const pagination = buildPaginationMeta({ total: filteredTotal, page: requestedPage, pageSize });
  const users =
    requestedPage > pagination.totalPages && pagination.totalPages > 0
      ? await prisma.user.findMany({
          where,
          select: userSelect,
          orderBy: { createdAt: 'desc' },
          skip: pagination.skip,
          take: pagination.pageSize,
        })
      : firstPageUsers;

  return (
    <div className="max-w-5xl">
      <AdminNav active="users" />
      <PageHeader
        eyebrow={t('adm_eyebrow', lang)}
        title={t('adm_users_title', lang)}
        description={t('adm_users_desc', lang)}
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard label={t('adm_total_users', lang)} value={totalCount} />
        <StatCard label={t('adm_users_suspended', lang)} value={suspendedCount} tone={suspendedCount > 0 ? 'amber' : 'default'} />
        <StatCard
          label={t('adm_users_breakdown', lang)}
          value={t('adm_users_breakdown_val', lang, { landlords: landlordCount, tenants: tenantCount })}
        />
      </div>

      <form method="GET" className="mb-6 grid gap-3 rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-4 md:grid-cols-3">
        <input
          name="q"
          defaultValue={q}
          placeholder={t('adm_users_search_ph', lang)}
          className="bg-white/5 border border-[rgba(196,154,60,0.2)] text-white rounded-lg px-3 py-2 text-sm focus:border-[rgba(196,154,60,0.5)] focus:outline-none placeholder:text-white/30"
        />
        <select
          name="role"
          defaultValue={roleFilter}
          className="bg-white/5 border border-[rgba(196,154,60,0.2)] text-white rounded-lg px-3 py-2 text-sm focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
        >
          <option value="all">{t('adm_users_all_roles', lang)}</option>
          <option value="LANDLORD">{t('wiz_s2_mgr_landlord', lang)}</option>
          <option value="TENANT">{t('wiz_s2_mgr_tenant', lang)}</option>
        </select>
        <select
          name="status"
          defaultValue={statusFilter}
          className="bg-white/5 border border-[rgba(196,154,60,0.2)] text-white rounded-lg px-3 py-2 text-sm focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
        >
          <option value="all">{t('adm_users_status_all', lang)}</option>
          <option value="active">{t('adm_users_status_active', lang)}</option>
          <option value="suspended">{t('adm_users_status_suspended', lang)}</option>
          <option value="deleted">{t('adm_users_status_deleted', lang)}</option>
        </select>
        <button
          type="submit"
          className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2.5 text-sm font-semibold text-[#1C2740] hover:opacity-90 md:col-span-3"
        >
          {t('adm_btn_filter', lang)}
        </button>
      </form>

      {users.length === 0 ? (
        <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-12 text-center">
          <p className="text-base font-semibold text-white/70">{t('adm_users_empty_title', lang)}</p>
          <p className="mt-1 text-sm text-white/40">{t('adm_users_empty_desc', lang)}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {users.map((user) => {
            const kyc = getKycBadge(user.isVerified, user.kycSubmission?.status ?? null, lang);
            const activityCount =
              user.role === 'LANDLORD'
                ? user._count.ownedProperties
                : user._count.tenancies;
            const activityLabel =
              user.role === 'LANDLORD'
                ? activityCount === 1
                  ? t('adm_users_props_one', lang, { count: activityCount })
                  : t('adm_users_props_other', lang, { count: activityCount })
                : activityCount === 1
                  ? t('adm_users_tenancies_one', lang, { count: activityCount })
                  : t('adm_users_tenancies_other', lang, { count: activityCount });

            return (
              <div
                key={user.id}
                className={`rounded-xl border bg-[#1C2740] p-4 ${user.isSuspended ? 'border-[rgba(248,113,113,0.25)]' : 'border-[rgba(196,154,60,0.15)]'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-white">{user.name}</p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          user.role === 'LANDLORD'
                            ? 'bg-[rgba(196,154,60,0.08)] text-[#C49A3C]'
                            : 'bg-[rgba(74,222,128,0.12)] text-[#4ade80]'
                        }`}
                      >
                        {user.role === 'LANDLORD' ? t('wiz_s2_mgr_landlord', lang) : t('wiz_s2_mgr_tenant', lang)}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${kyc.cls}`}>
                        {kyc.label}
                      </span>
                      {user.isSuspended && (
                        <span className="rounded-full bg-[rgba(248,113,113,0.12)] px-2 py-0.5 text-xs font-semibold text-[#f87171]">
                          {t('adm_users_status_suspended', lang)}
                        </span>
                      )}
                      {user.deletedAt && (
                        <span className="rounded-full bg-[rgba(248,113,113,0.2)] px-2 py-0.5 text-xs font-semibold text-[#f87171]">
                          {t('adm_users_status_deleted', lang)}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-white/50">{user.email}</p>
                    <p className="mt-1 text-xs text-white/40">
                      {activityLabel} · {t('adm_users_joined', lang, { date: formatDateMY(user.createdAt, lang) })}
                    </p>
                    {user.deletedAt && user.deletedReason && (
                      <p className="mt-1 text-xs text-[#f87171]/80">
                        {t('adm_users_deletion_reason', lang, { reason: user.deletedReason })}
                      </p>
                    )}
                  </div>
                  {!user.deletedAt && (
                    <div className="flex shrink-0 items-center gap-2">
                      {user.isVerified && (
                        <RevokeButton revokeUrl={`/api/admin/users/${user.id}/revoke`} />
                      )}
                      <SuspendButton
                        userId={user.id}
                        userName={user.name}
                        isSuspended={user.isSuspended}
                      />
                      <DeleteUserButton userId={user.id} userName={user.name} />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationNav
        basePath="/dashboard/admin/users"
        params={{ q, role: roleFilter, status: statusFilter }}
        page={pagination.page}
        totalPages={pagination.totalPages}
        total={pagination.total}
        itemLabel={t('adm_users_items', lang)}
        lang={lang}
      />
    </div>
  );
}
