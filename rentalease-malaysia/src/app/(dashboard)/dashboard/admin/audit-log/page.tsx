import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PageHeader } from '@/components/ui/RedesignPrimitives';
import { AdminNav } from '@/components/ui/AdminTabBar';
import PaginationNav from '@/components/ui/PaginationNav';
import { buildPaginationMeta, parsePageParam } from '@/lib/pagination';
import { localeFor, t, toLanguage, type MessageKey } from '@/lib/i18n';

// Every action written via logAudit() in src/app/api. Unknown values fall
// back to the raw action string.
const ACTION_LABEL_KEYS: Record<string, MessageKey> = {
  USER_DELETED: 'adm_act_USER_DELETED',
  USER_SUSPENDED: 'adm_act_USER_SUSPENDED',
  USER_REACTIVATED: 'adm_act_USER_REACTIVATED',
  USER_VERIFICATION_REVOKED: 'adm_act_USER_VERIFICATION_REVOKED',
  KYC_APPROVED: 'adm_act_KYC_APPROVED',
  KYC_REJECTED: 'adm_act_KYC_REJECTED',
  PROPERTY_DELETED: 'adm_act_PROPERTY_DELETED',
  PROPERTY_VERIFIED: 'adm_act_PROPERTY_VERIFIED',
  PROPERTY_REJECTED: 'adm_act_PROPERTY_REJECTED',
  PROPERTY_VERIFICATION_REVOKED: 'adm_act_PROPERTY_VERIFICATION_REVOKED',
  PROPERTY_PHOTO_DELETED: 'adm_act_PROPERTY_PHOTO_DELETED',
  ROOM_DELETED: 'adm_act_ROOM_DELETED',
  TENANCY_DECLINED: 'adm_act_INVITATION_DECLINED',
  TENANCY_WITHDRAWN: 'adm_act_TENANCY_WITHDRAWN',
  TENANCY_CANCELLED: 'adm_act_TENANCY_CANCELLED',
  TENANCY_INVITATION_EXPIRED: 'adm_act_INVITATION_EXPIRED',
  AGREEMENT_DELETED: 'adm_act_AGREEMENT_DELETED',
  CONDITION_REPORT_DELETED: 'adm_act_CONDITION_REPORT_DELETED',
  CONDITION_PHOTO_DELETED: 'adm_act_CONDITION_PHOTO_DELETED',
  CO_TENANT_DELETED: 'adm_act_CO_TENANT_DELETED',
};

// Entity names actually written to AuditLog.entityName.
const ENTITIES = [
  'User',
  'KycSubmission',
  'Property',
  'PropertyPhoto',
  'Room',
  'Tenancy',
  'Agreement',
  'ConditionReport',
  'ConditionPhoto',
  'CoTenant',
];

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; page?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'ADMIN') redirect('/dashboard/admin');
  const lang = toLanguage(session.user.language);
  const locale = localeFor(lang);

  const params = await searchParams;
  const entityFilter =
    params.entity && ENTITIES.includes(params.entity) ? params.entity : 'all';
  const requestedPage = parsePageParam(params.page);
  const pageSize = 20;

  const where = entityFilter !== 'all' ? { entityName: entityFilter } : {};

  const total = await prisma.auditLog.count({ where });
  const pagination = buildPaginationMeta({
    total,
    page: requestedPage,
    pageSize,
  });

  const logs = await prisma.auditLog.findMany({
    where,
    include: { actor: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'desc' },
    skip: pagination.skip,
    take: pagination.pageSize,
  });

  return (
    <div className="max-w-5xl">
      <AdminNav active="audit-log" />
      <PageHeader
        eyebrow={t('adm_eyebrow', lang)}
        title={t('adm_audit_title', lang)}
        description={t('adm_audit_desc', lang)}
      />

      <form method="GET" className="mb-6 flex gap-3">
        <select
          name="entity"
          defaultValue={entityFilter}
          className="bg-white/5 border border-[rgba(196,154,60,0.2)] text-white rounded-lg px-3 py-2 text-sm focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
        >
          <option value="all">{t('adm_audit_all_entities', lang)}</option>
          {ENTITIES.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2.5 text-sm font-semibold text-[#1C2740] hover:opacity-90"
        >
          {t('adm_btn_filter', lang)}
        </button>
      </form>

      {logs.length === 0 ? (
        <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-12 text-center">
          <p className="text-base font-semibold text-white/70">{t('adm_audit_empty', lang)}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {logs.map((log) => {
            const labelKey = ACTION_LABEL_KEYS[log.action];
            return (
              <div key={log.id} className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-[rgba(248,113,113,0.12)] px-2 py-0.5 text-xs font-semibold text-[#f87171]">
                      {labelKey ? t(labelKey, lang) : log.action}
                    </span>
                    <p className="mt-1 text-sm font-semibold text-white">
                      {log.entityName} — <span className="font-mono text-xs text-white/50">{log.entityId}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-white/50">
                      {t('adm_audit_by', lang, { name: log.actor.name, email: log.actor.email })}
                      {log.reason && <> · {t('adm_audit_reason', lang, { reason: log.reason })}</>}
                      {log.ipAddress && <> · {t('adm_audit_ip', lang, { ip: log.ipAddress })}</>}
                    </p>
                  </div>
                  <p className="text-xs text-white/40">
                    {new Date(log.createdAt).toLocaleString(locale)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationNav
        basePath="/dashboard/admin/audit-log"
        params={{ entity: entityFilter }}
        page={pagination.page}
        totalPages={pagination.totalPages}
        total={pagination.total}
        itemLabel={t('adm_audit_items', lang)}
        lang={lang}
      />
    </div>
  );
}
