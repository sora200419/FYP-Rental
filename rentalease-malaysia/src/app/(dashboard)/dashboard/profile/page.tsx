import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import ProfileForm from '@/components/ui/ProfileForm';
import LanguageSwitcher from '@/components/ui/LanguageSwitcher';
import LandlordPaymentDetailsForm from '@/components/ui/LandlordPaymentDetailsForm';
import ChangePasswordForm from '@/components/ui/ChangePasswordForm';
import EmailVerificationBanner from '@/components/ui/EmailVerificationBanner';
import { duitNowQrFileHref } from '@/lib/privateFiles';
import { localeFor, t, tc, toLanguage } from '@/lib/i18n';

export default async function ProfilePage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');
  const lang = toLanguage(session.user.language);

  // Fetch the full user record — we need icNumber, phone, name and landlord payout info
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerifiedAt: true,
      phone: true,
      icNumber: true,
      isVerified: true,
      role: true,
      bankName: true,
      bankAccountNo: true,
      bankAccountHolder: true,
      duitNowQrUrl: true,
      createdAt: true,
    },
  });

  const kycSubmission = await prisma.kycSubmission.findUnique({
    where: { userId: session.user.id },
    select: { status: true, rejectedReason: true },
  });

  if (!user) redirect('/login');

  // Count how many agreements this user is a party to — shown as context
  // so the user understands why their IC matters for the platform
  const agreementCount =
    user.role === 'TENANT'
      ? await prisma.agreement.count({
          where: { tenancy: { tenantId: user.id } },
        })
      : await prisma.agreement.count({
          where: {
            tenancy: { room: { property: { landlordId: user.id } } },
          },
        });

  const formatDate = (date: Date) =>
    new Date(date).toLocaleDateString(localeFor(lang), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

  const isVerified = user.isVerified;
  const emailVerified = Boolean(user.emailVerifiedAt);
  const roleLabel =
    user.role === 'LANDLORD'
      ? t('role_LANDLORD', lang)
      : user.role === 'TENANT'
        ? t('role_TENANT', lang)
        : t('role_ADMIN', lang);

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">{t('profile_title', lang)}</h1>
        <p className="text-white/50 mt-1 text-sm">
          {t('profile_desc', lang)}
        </p>
      </div>

      {/* Account overview card — read-only summary for context */}
      <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6 mb-6">
        <h2 className="text-xs font-semibold text-white/30 uppercase tracking-wider mb-4">
          {t('profile_account_overview', lang)}
        </h2>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-white/40">{t('profile_member_since', lang)}</p>
            <p className="font-medium text-white mt-0.5">
              {formatDate(user.createdAt)}
            </p>
          </div>
          <div>
            <p className="text-white/40">{t('profile_role', lang)}</p>
            <p className="font-medium text-white mt-0.5">{roleLabel}</p>
          </div>
          <div>
            <p className="text-white/40">{t('profile_agreements', lang)}</p>
            <p className="font-medium text-white mt-0.5">
              {tc('profile_agreement', agreementCount, lang)}
            </p>
          </div>
          <div>
            <p className="text-white/40">{t('profile_verification', lang)}</p>
            <div className="mt-0.5 flex items-center gap-2">
              <p className={`font-medium ${
                isVerified ? 'text-[#4ade80]'
                : kycSubmission?.status === 'PENDING' ? 'text-[#C49A3C]'
                : kycSubmission?.status === 'REJECTED' ? 'text-[#f87171]'
                : 'text-[#E8B84B]'
              }`}>
                {isVerified ? t('profile_verified', lang)
                  : kycSubmission?.status === 'PENDING' ? t('profile_under_review', lang)
                  : kycSubmission?.status === 'REJECTED' ? t('profile_rejected', lang)
                  : t('profile_not_started', lang)}
              </p>
              {!isVerified && !kycSubmission && (
                <a href="/dashboard/kyc" className="text-xs text-[#C49A3C] hover:text-[#E8B84B] transition-colors font-medium">
                  {t('profile_verify_now', lang)}
                </a>
              )}
              {kycSubmission?.status === 'REJECTED' && (
                <a href="/dashboard/kyc" className="text-xs text-[#f87171] hover:text-[#fca5a5] transition-colors font-medium">
                  {t('profile_resubmit', lang)}
                </a>
              )}
            </div>
          </div>
          <div className="col-span-2 border-t border-white/10 pt-3">
            <p className="text-white/40">{t('email_status_label', lang)}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-3">
              <span className={`font-medium ${emailVerified ? 'text-[#4ade80]' : 'text-[#E8B84B]'}`}>
                {emailVerified ? t('email_status_verified', lang) : t('email_status_unverified', lang)}
              </span>
              {!emailVerified && <EmailVerificationBanner compact />}
            </div>
          </div>
        </div>
      </div>

      {/* Display language */}
      <div className="mb-6 bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6">
        <LanguageSwitcher />
      </div>

      {/* Profile edit form */}
      <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6 mb-6">
        <ProfileForm
          initialName={user.name}
          initialPhone={user.phone}
          initialIcNumber={user.icNumber}
          kycStatus={kycSubmission?.status ?? null}
          email={user.email}
          role={user.role}
        />
      </div>

      {/* Landlord payout bank details & DuitNow QR */}
      {user.role === 'LANDLORD' && (
        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6 mb-6">
          <LandlordPaymentDetailsForm
            initialBankName={user.bankName}
            initialBankAccountNo={user.bankAccountNo}
            initialBankAccountHolder={user.bankAccountHolder}
            initialQrHref={user.duitNowQrUrl ? duitNowQrFileHref(user.id) : null}
          />
        </div>
      )}

      {/* Security — in-app password change */}
      <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6">
        <ChangePasswordForm />
      </div>

    </div>
  );
}
