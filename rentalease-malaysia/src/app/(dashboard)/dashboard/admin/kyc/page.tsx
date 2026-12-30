import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { kycImageHref } from '@/lib/privateFiles';
import { AdminNav } from '@/components/ui/AdminTabBar';
import { PageHeader } from '@/components/ui/RedesignPrimitives';
import AdminKycActions from './AdminKycActions';
import { formatMalaysianIcInput } from '@/lib/icRedaction';
import PaginationNav from '@/components/ui/PaginationNav';
import { buildPaginationMeta, parsePageParam } from '@/lib/pagination';
import { localeFor, t, toLanguage } from '@/lib/i18n';

export default async function AdminKycPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'ADMIN') redirect('/dashboard/admin');
  const lang = toLanguage(session.user.language);
  const locale = localeFor(lang);

  const params = await searchParams;
  const requestedPage = parsePageParam(params.page);
  const pageSize = 15;
  const where = { status: 'PENDING' as const, user: { deletedAt: null } };

  const total = await prisma.kycSubmission.count({ where });
  const pagination = buildPaginationMeta({
    total,
    page: requestedPage,
    pageSize,
  });

  const submissions = await prisma.kycSubmission.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, email: true, role: true, icNumber: true } },
    },
    orderBy: { submittedAt: 'asc' },
    skip: pagination.skip,
    take: pagination.pageSize,
  });

  return (
    <div className="max-w-4xl">
      <AdminNav active="kyc" />
      <PageHeader
        eyebrow={t('adm_eyebrow', lang)}
        title={t('adm_kyc_title', lang)}
        description={t('adm_kyc_desc', lang)}
      />

      {submissions.length === 0 ? (
        <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-12 text-center">
          <p className="font-semibold text-white/70">{t('adm_kyc_empty_title', lang)}</p>
          <p className="mt-1 text-sm text-white/40">{t('adm_kyc_empty_desc', lang)}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {submissions.map((sub) => (
            <div key={sub.id} className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-5">
              <div className="mb-4">
                <p className="font-semibold text-white">{sub.user.name}</p>
                <p className="text-xs text-white/50">{sub.user.email}</p>
                <p className="mt-1 text-xs font-mono text-[#E8B84B]">
                  {t('adm_kyc_registered_ic', lang)}{' '}
                  {sub.user.icNumber
                    ? formatMalaysianIcInput(sub.user.icNumber, null).formatted
                    : t('adm_kyc_not_provided', lang)}
                </p>
                <p className="mt-0.5 text-xs text-white/40">
                  {sub.user.role} ·{' '}
                  {t('adm_kyc_submitted', lang, {
                    date: new Date(sub.submittedAt).toLocaleDateString(locale, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    }),
                  })}
                </p>
              </div>

                <div className="mb-4 grid grid-cols-3 gap-3">
                  {[
                    { href: kycImageHref(sub.id, 'front'), label: t('adm_kyc_ic_front', lang) },
                    { href: kycImageHref(sub.id, 'back'), label: t('adm_kyc_ic_back', lang) },
                    { href: kycImageHref(sub.id, 'selfie'), label: t('adm_kyc_selfie', lang) },
                  ].map(({ href, label }) => (
                    <a key={label} href={href} target="_blank" rel="noreferrer" className="group block">
                      <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-[rgba(196,154,60,0.15)] bg-[#0f172a]">
                        {/* Private image served via a permission-checked redirect, so
                            it bypasses the next/image optimizer (which has no session). */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={href} alt={label} className="h-full w-full object-cover group-hover:opacity-90 transition-opacity" />
                      </div>
                      <p className="mt-1 text-center text-xs text-white/40">{label}</p>
                    </a>
                  ))}
                </div>

              <AdminKycActions submissionId={sub.id} />
            </div>
          ))}
        </div>
      )}

      <PaginationNav
        basePath="/dashboard/admin/kyc"
        page={pagination.page}
        totalPages={pagination.totalPages}
        total={pagination.total}
        itemLabel={t('adm_kyc_items', lang)}
        lang={lang}
      />
    </div>
  );
}
