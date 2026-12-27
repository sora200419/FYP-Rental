import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import PaymentProofUploader from '@/components/ui/PaymentProofUploader';
import DepositProofUploader from '@/components/ui/DepositProofUploader';
import LandlordPaymentInfoCard from '@/components/ui/LandlordPaymentInfoCard';
import { PageHeader } from '@/components/ui/RedesignPrimitives';
import {
  buildTenantPaymentsTenancyQuery,
  getTenantPaymentStats,
  getTenantRentPaymentDisplayStatus,
} from '@/lib/tenantPayments';
import { isPaymentOverdueInMalaysia } from '@/lib/malaysiaTime';
import { calculateRentLatePenalty } from '@/lib/latePenalty';
import {
  depositProofFileHref,
  duitNowQrFileHref,
  isPdfAssetUrl,
  paymentProofFileHref,
} from '@/lib/privateFiles';
import { isZeroDeposit } from '@/lib/tenancyLifecycle';
import { localeFor, statusLabel, t, toLanguage } from '@/lib/i18n';

const PILL_BASE =
  'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium';

const STATUS_STYLE: Record<string, string> = {
  PENDING: `${PILL_BASE} bg-white/8 text-white/50 ring-1 ring-[rgba(196,154,60,0.15)] ring-inset`,
  UNDER_REVIEW: `${PILL_BASE} bg-[rgba(196,154,60,0.12)] text-[#C49A3C] ring-1 ring-[rgba(196,154,60,0.3)] ring-inset`,
  PAID: `${PILL_BASE} bg-[rgba(74,222,128,0.12)] text-[#4ade80] ring-1 ring-[rgba(74,222,128,0.3)] ring-inset`,
  LATE: `${PILL_BASE} bg-[rgba(248,113,113,0.12)] text-[#f87171] ring-1 ring-[rgba(248,113,113,0.3)] ring-inset`,
  WAIVED: `${PILL_BASE} bg-white/8 text-white/50 ring-1 ring-[rgba(196,154,60,0.15)] ring-inset`,
};

export default async function TenantPaymentsPage() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'TENANT') redirect('/login');
  const lang = toLanguage(session.user.language);

  const tenancies = await prisma.tenancy.findMany(
    buildTenantPaymentsTenancyQuery(session.user.id),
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
  const overallStats = getTenantPaymentStats(tenancies);

  return (
    <div>
      <PageHeader
        eyebrow={t('payments_eyebrow_tenant', lang)}
        title={t('payments_title', lang)}
        description={t('payments_desc_tenant', lang)}
      />

      {tenancies.length === 0 && (
        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-12 text-center">
          <p className="text-white/70 font-semibold">No tenancy found</p>
          <p className="text-sm text-white/40 mt-1">
            Payment tracking will be available once your landlord links you to a
            tenancy.
          </p>
        </div>
      )}

      {tenancies.length > 0 && (
        <div
          className={`grid grid-cols-2 ${
            overallStats.waived > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'
          } gap-4 mb-6`}
        >
          <StatBox label={t('payments_stat_total', lang)} value={overallStats.total} color="text-white" />
          <StatBox
            label={t('payments_stat_paid', lang)}
            value={overallStats.paid}
            color="text-[#4ade80]"
          />
          <StatBox
            label={t('payments_stat_pending', lang)}
            value={overallStats.pending}
            color="text-[#facc15]"
          />
          <StatBox
            label={t('payments_stat_under_review', lang)}
            value={overallStats.underReview}
            color="text-[#C49A3C]"
          />
          {overallStats.waived > 0 && (
            <StatBox
              label={t('payments_stat_waived', lang)}
              value={overallStats.waived}
              color="text-white/60"
            />
          )}
        </div>
      )}

      <div className="space-y-8">
        {tenancies.map((tenancy) => {
          const tenancyStats = getTenantPaymentStats([tenancy]);
          const propertyLabel = `${tenancy.room.property.address}, ${tenancy.room.property.city}`;
          const landlord = tenancy.room.property.landlord;
          const isOngoing = tenancy.status === 'PENDING' || tenancy.status === 'ACTIVE';
          const depositAmountNumber = Number(tenancy.depositAmount);
          const zeroDeposit = isZeroDeposit(depositAmountNumber);

          return (
            <section
              key={tenancy.id}
              className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#111827]/40 p-4 sm:p-5"
            >
              <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {propertyLabel}
                  </p>
                  <p className="mt-0.5 text-xs text-white/40">
                    Room: {tenancy.room.label} | Tenancy period:{' '}
                    {formatDate(tenancy.startDate)} to{' '}
                    {formatDate(tenancy.endDate)}
                  </p>
                </div>
                <span className="w-fit rounded-full bg-white/8 px-2.5 py-1 text-xs font-semibold text-white/50">
                  {statusLabel('tenancy', tenancy.status, lang)}
                </span>
              </div>

              {isOngoing && (
                <div className="mb-5">
                  <LandlordPaymentInfoCard
                    landlordName={landlord.name}
                    bankName={landlord.bankName}
                    bankAccountNo={landlord.bankAccountNo}
                    bankAccountHolder={landlord.bankAccountHolder}
                    qrHref={landlord.duitNowQrUrl ? duitNowQrFileHref(landlord.id) : null}
                  />
                </div>
              )}

              <div
                className={`bg-[#1C2740] rounded-xl border p-5 mb-6 ${
                  zeroDeposit
                    ? 'border-[rgba(196,154,60,0.15)]'
                    : tenancy.depositStatus === 'UNDER_REVIEW'
                      ? 'border-[rgba(251,191,36,0.25)]'
                      : tenancy.depositStatus === 'PAID'
                        ? 'border-[rgba(74,222,128,0.3)]'
                        : tenancy.depositStatus === 'REJECTED'
                          ? 'border-[rgba(248,113,113,0.3)]'
                          : 'border-[rgba(196,154,60,0.15)]'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Security Deposit
                    </p>
                    <p className="text-xs text-white/40 mt-0.5">
                      {formatRM(tenancy.depositAmount)} |{' '}
                      {zeroDeposit ? 'no deposit required' : 'one-time payment'}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                      zeroDeposit
                        ? 'bg-white/8 text-white/50'
                        : tenancy.depositStatus === 'PAID'
                          ? 'bg-[rgba(74,222,128,0.12)] text-[#4ade80]'
                          : tenancy.depositStatus === 'UNDER_REVIEW'
                            ? 'bg-[rgba(251,191,36,0.08)] text-[#facc15]'
                            : tenancy.depositStatus === 'REJECTED'
                              ? 'bg-[rgba(248,113,113,0.12)] text-[#f87171]'
                              : 'bg-white/8 text-white/50'
                    }`}
                  >
                    {zeroDeposit
                      ? 'Not Required'
                      : tenancy.depositStatus === 'UNDER_REVIEW'
                        ? 'Under Review'
                        : tenancy.depositStatus === 'PAID'
                          ? 'Confirmed'
                          : tenancy.depositStatus === 'REJECTED'
                            ? 'Rejected'
                            : 'Pending'}
                  </span>
                </div>
                {/* Deposit proof can only be submitted while the tenancy is
                    ongoing — the API rejects uploads for ended tenancies. */}
                {zeroDeposit ? (
                  <p className="text-xs text-white/40">
                    No security deposit is required for this tenancy.
                  </p>
                ) : tenancy.status === 'PENDING' || tenancy.status === 'ACTIVE' ? (
                  <DepositProofUploader
                    tenancyId={tenancy.id}
                    depositStatus={tenancy.depositStatus}
                    depositRejectionReason={tenancy.depositRejectionReason}
                    existingProofs={tenancy.depositProofs.map((proof) => ({
                      id: proof.id,
                      imageUrl: depositProofFileHref(proof.id),
                      isPdf: isPdfAssetUrl(proof.imageUrl),
                    }))}
                    depositAmount={formatRM(tenancy.depositAmount)}
                    depositAmountNumber={depositAmountNumber}
                  />
                ) : (
                  <p className="text-xs text-white/40">
                    This tenancy has ended — deposit proof can no longer be uploaded.
                  </p>
                )}
              </div>

              {tenancy.rentPayments.length === 0 ? (
                <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-8 text-center">
                  <p className="text-white/70 font-semibold">
                    No rent schedule yet
                  </p>
                  <p className="text-sm text-white/40 mt-1">
                    {zeroDeposit
                      ? 'Your monthly payment schedule will appear here once your agreement is signed.'
                      : 'Your monthly payment schedule will appear here once your agreement is signed and the deposit is confirmed.'}
                  </p>
                </div>
              ) : (
                <div>
                  <div
                    className={`grid grid-cols-2 ${
                      tenancyStats.waived > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'
                    } gap-4 mb-6`}
                  >
                    <StatBox
                      label={t('payments_stat_total', lang)}
                      value={tenancyStats.total}
                      color="text-white"
                    />
                    <StatBox
                      label={t('payments_stat_paid', lang)}
                      value={tenancyStats.paid}
                      color="text-[#4ade80]"
                    />
                    <StatBox
                      label={t('payments_stat_pending', lang)}
                      value={tenancyStats.pending}
                      color="text-[#facc15]"
                    />
                    <StatBox
                      label={t('payments_stat_under_review', lang)}
                      value={tenancyStats.underReview}
                      color="text-[#C49A3C]"
                    />
                    {tenancyStats.waived > 0 && (
                      <StatBox
                        label={t('payments_stat_waived', lang)}
                        value={tenancyStats.waived}
                        color="text-white/60"
                      />
                    )}
                  </div>

                  <div className="space-y-4">
                    {tenancy.rentPayments.map((payment) => {
                      const displayStatus = getTenantRentPaymentDisplayStatus(
                        tenancy,
                        payment,
                      );
                      const isOverdue =
                        (displayStatus === 'PENDING' ||
                          displayStatus === 'LATE') &&
                        isPaymentOverdueInMalaysia(payment.dueDate, 0, today);
                      const penalty = calculateRentLatePenalty({
                        dueDate: payment.dueDate,
                        monthlyRent: Number(payment.amount),
                        status: displayStatus,
                        gracePeriodDays: tenancy.agreementPreferences?.gracePeriodDays,
                        latePenaltyType: tenancy.agreementPreferences?.latePenaltyType,
                        latePenaltyAmount:
                          tenancy.agreementPreferences?.latePenaltyAmount !== null &&
                          tenancy.agreementPreferences?.latePenaltyAmount !== undefined
                            ? Number(tenancy.agreementPreferences.latePenaltyAmount)
                            : null,
                        lateFeeWaivedAt: payment.lateFeeWaivedAt,
                        now: today,
                      });

                      return (
                        <div
                          key={payment.id}
                          className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-5"
                        >
                          <div className="flex items-center justify-between mb-4">
                            <div>
                              <p className="text-sm font-semibold text-white">
                                {formatDate(payment.dueDate)}
                              </p>
                              <p className="text-xs text-white/40">
                                {formatRM(payment.amount)}
                                {penalty.effectiveFee > 0 && (
                                  <span className="ml-2 text-[#f87171] font-medium">
                                    · {t('late_fee_accrued', lang)}: {formatRM(penalty.effectiveFee)} ({t('late_fee_total_due', lang)}: {formatRM(penalty.totalPayable)})
                                  </span>
                                )}
                              </p>
                              {penalty.inGracePeriod && penalty.policySummary && (
                                <p className="mt-1 text-[11px] text-[#facc15]">
                                  {t('late_fee_grace', lang)} · {penalty.policySummary}
                                </p>
                              )}
                              {penalty.rawFee > 0 && penalty.waived && (
                                <p className="mt-1 text-[11px] text-[#4ade80]">
                                  {t('late_fee_waived', lang)}
                                </p>
                              )}
                            </div>
                            <span
                              className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                                isOverdue
                                  ? 'bg-[rgba(248,113,113,0.12)] text-[#f87171]'
                                  : (STATUS_STYLE[displayStatus] ??
                                    'bg-white/8 text-white/50')
                              }`}
                            >
                              {isOverdue
                                ? t('payment_overdue', lang)
                                : statusLabel('payment', displayStatus, lang)}
                            </span>
                          </div>

                          <PaymentProofUploader
                            paymentId={payment.id}
                            currentStatus={displayStatus}
                            rejectionReason={payment.rejectionReason}
                            existingProofs={payment.proofs.map((proof) => ({
                              id: proof.id,
                              imageUrl: paymentProofFileHref(proof.id),
                              isPdf: isPdfAssetUrl(proof.imageUrl),
                            }))}
                          />

                          {displayStatus === 'PAID' && (
                            <div className="mt-3 pt-3 border-t border-[rgba(196,154,60,0.12)] flex justify-end">
                              <a
                                href={`/api/payments/${encodeURIComponent(payment.id)}/receipt`}
                                download
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(196,154,60,0.35)] bg-[rgba(196,154,60,0.08)] px-3 py-1.5 text-xs font-semibold text-[#E8B84B] hover:bg-[rgba(196,154,60,0.18)] transition-colors"
                              >
                                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                                {t('payments_download_receipt', lang)}
                              </a>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function StatBox({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-4 text-center">
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
      <p className="text-xs text-white/40 mt-1">{label}</p>
    </div>
  );
}
