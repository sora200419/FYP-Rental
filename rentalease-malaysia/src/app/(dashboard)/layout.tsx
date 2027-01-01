import { redirect } from 'next/navigation';
import { getCachedLayoutUser, getCachedSession } from '@/lib/serverSession';
import KycPendingBanner from '@/components/ui/KycPendingBanner';
import EmailVerificationBanner from '@/components/ui/EmailVerificationBanner';
import DashboardShell from '@/components/ui/DashboardShell';
import { LanguageProvider } from '@/components/providers/LanguageProvider';
import { toLanguage } from '@/lib/i18n';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCachedSession();
  if (!session) redirect('/login');
  if (session.user.isSuspended) redirect('/login?reason=suspended');

  let isVerified = true;
  let emailVerified = true;
  let kycState: 'none' | 'PENDING' | 'REJECTED' = 'none';
  let rejectedReason: string | null = null;

  if (session.user.role !== 'ADMIN') {
    const user = await getCachedLayoutUser(session.user.id);
    isVerified = user?.isVerified ?? false;
    emailVerified = Boolean(user?.emailVerifiedAt);
    const sub = user?.kycSubmission;
    if (sub?.status === 'PENDING') kycState = 'PENDING';
    else if (sub?.status === 'REJECTED') {
      kycState = 'REJECTED';
      rejectedReason = sub.rejectedReason ?? null;
    }
  }

  const lang = toLanguage(session.user.language);

  return (
    <LanguageProvider lang={lang}>
      <div lang={lang === 'ms' ? 'ms' : 'en'} className="contents">
        <DashboardShell>
          {!emailVerified && <EmailVerificationBanner />}
          {!isVerified && (
            <KycPendingBanner
              role={session.user.role}
              kycState={kycState}
              rejectedReason={rejectedReason}
              lang={lang}
            />
          )}
          {children}
        </DashboardShell>
      </div>
    </LanguageProvider>
  );
}
