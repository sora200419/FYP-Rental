import { getCachedSession } from '@/lib/serverSession';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import KycWizard from '@/components/kyc/KycWizard';
import { getKycPageState } from '@/lib/kyc-workflow';
import { t, toLanguage } from '@/lib/i18n';

export default async function KycPage() {
  const session = await getCachedSession();
  if (!session) redirect('/login');
  if (session.user.role === 'ADMIN') redirect('/dashboard/admin');
  const lang = toLanguage(session.user.language);

  const [user, submission] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isVerified: true },
    }),
    prisma.kycSubmission.findUnique({
      where: { userId: session.user.id },
      select: { status: true, rejectedReason: true },
    }),
  ]);

  const pageState = getKycPageState({
    isVerified: user?.isVerified ?? false,
    submissionStatus: submission?.status ?? null,
  });

  if (pageState === 'redirect-profile') redirect('/dashboard/profile');
  if (pageState === 'under-review') {
    return (
      <div className="max-w-lg">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-white">{t('kyc_page_title', lang)}</h1>
        </div>
        <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-5 py-4">
          <p className="font-semibold text-[#C49A3C] text-sm">{t('kyc_under_review_title', lang)}</p>
          <p className="mt-0.5 text-xs text-[#C49A3C]">
            {t('kyc_under_review_body', lang)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">{t('kyc_page_title', lang)}</h1>
        <p className="mt-1 text-sm text-white/50">
          {t('kyc_page_desc', lang)}
        </p>
      </div>

      {submission?.status === 'REJECTED' && (
        <div className="mb-6 rounded-xl border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-5 py-4">
          <p className="font-semibold text-[#f87171] text-sm">{t('kyc_rejected_banner_title', lang)}</p>
          <p className="mt-0.5 text-xs text-[#f87171]">{submission.rejectedReason}</p>
          <p className="mt-1 text-xs text-[#f87171]">{t('kyc_rejected_banner_hint', lang)}</p>
        </div>
      )}

      <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-6">
        <KycWizard />
      </div>
    </div>
  );
}
