'use client';

import { useState, useMemo } from 'react';
import { useT } from '@/components/providers/LanguageProvider';

interface FinalizeChecklistBase {
  hasRawContent: boolean;
  isWizardComplete: boolean;
  unresolvedStructuredRequests: number;
  hasRequiredIdentityData: boolean;
  isFinalizableStatus: boolean;
}

export interface CurrentTerms {
  startDate: string;
  endDate: string;
  monthlyRent: number;
  depositAmount: number;
}

interface ExtractedTerms {
  startDate: string | null;
  endDate: string | null;
  monthlyRent: number | null;
  depositAmount: number | null;
}

interface Props {
  agreementId: string;
  currentTerms: CurrentTerms;
  finalizeChecklistBase: FinalizeChecklistBase;
  onFinalized: () => void;
}

type Step = 'idle' | 'extracting' | 'confirming' | 'finalizing';

function toDateInput(iso: string) {
  return iso.slice(0, 10);
}

function TermField({
  label,
  currentRaw,
  extractedRaw,
  inputType,
  value,
  onChange,
  prefix,
  differsLabel,
  matchesLabel,
  unknownLabel,
  systemHasLabel,
}: {
  label: string;
  currentRaw: string;
  extractedRaw: string | null;
  inputType: 'date' | 'number';
  value: string;
  onChange: (v: string) => void;
  prefix?: string;
  differsLabel: string;
  matchesLabel: string;
  unknownLabel: string;
  systemHasLabel: string;
}) {
  const differs = extractedRaw !== null && extractedRaw !== currentRaw;
  const unknown = extractedRaw === null;

  return (
    <div
      className={`rounded-xl border px-3 py-2.5 ${
        differs
          ? 'border-amber-400/35 bg-amber-500/10'
          : 'border-[rgba(196,154,60,0.16)] bg-[rgba(196,154,60,0.04)]'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">
          {label}
        </span>
        {differs && <span className="text-[10px] font-semibold text-[#E8B84B]">{differsLabel}</span>}
        {!differs && !unknown && (
          <span className="text-[10px] font-semibold text-emerald-400">{matchesLabel}</span>
        )}
        {unknown && <span className="text-[10px] text-white/40">{unknownLabel}</span>}
      </div>

      <div className="flex items-center gap-2">
        {prefix && <span className="shrink-0 text-[11px] text-white/40">{prefix}</span>}
        <input
          type={inputType}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          {...(inputType === 'number' ? { min: 0, step: '0.01' } : {})}
          className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs text-white focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
        />
      </div>

      {differs && <p className="mt-1 text-[10px] text-white/40">{systemHasLabel}</p>}
    </div>
  );
}

export default function AgreementFinalizeStep({
  agreementId,
  currentTerms,
  finalizeChecklistBase,
  onFinalized,
}: Props) {
  const { t } = useT();
  const [step, setStep] = useState<Step>('idle');
  const [reviewedRedFlags, setReviewedRedFlags] = useState(false);
  const [extracted, setExtracted] = useState<ExtractedTerms | null>(null);
  const [extractionFailed, setExtractionFailed] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);

  const [confirmedStartDate, setConfirmedStartDate] = useState(toDateInput(currentTerms.startDate));
  const [confirmedEndDate, setConfirmedEndDate] = useState(toDateInput(currentTerms.endDate));
  const [confirmedMonthlyRent, setConfirmedMonthlyRent] = useState(String(currentTerms.monthlyRent));
  const [confirmedDepositAmount, setConfirmedDepositAmount] = useState(
    String(currentTerms.depositAmount),
  );

  const checklistItems = useMemo(
    () => [
      { key: 'content', label: t('agree_fin_check_content'), passed: finalizeChecklistBase.hasRawContent },
      { key: 'wizard', label: t('agree_fin_check_wizard'), passed: finalizeChecklistBase.isWizardComplete },
      { key: 'identity', label: t('agree_fin_check_identity'), passed: finalizeChecklistBase.hasRequiredIdentityData },
      { key: 'status', label: t('agree_fin_check_status'), passed: finalizeChecklistBase.isFinalizableStatus },
      {
        key: 'requests',
        label:
          finalizeChecklistBase.unresolvedStructuredRequests === 0
            ? t('agree_fin_check_requests_ok')
            : t('agree_fin_check_requests_blocked', {
                count: finalizeChecklistBase.unresolvedStructuredRequests,
              }),
        passed: finalizeChecklistBase.unresolvedStructuredRequests === 0,
      },
      { key: 'review', label: t('agree_fin_check_review'), passed: reviewedRedFlags },
    ],
    [finalizeChecklistBase, reviewedRedFlags, t],
  );

  const checklistBlocked = checklistItems.some((item) => !item.passed);

  const handleStartFinalize = async () => {
    if (checklistBlocked) return;
    setStep('extracting');
    setExtractionFailed(false);
    try {
      const res = await fetch(`/api/agreements/${agreementId}/extract-terms`, { method: 'POST' });
      if (!res.ok) throw new Error('extraction failed');
      const data = (await res.json().catch(() => null)) as ExtractedTerms | null;
      if (!data) throw new Error(t('agree_editor_err_timeout'));
      setExtracted(data);
      setConfirmedStartDate(data.startDate ?? toDateInput(currentTerms.startDate));
      setConfirmedEndDate(data.endDate ?? toDateInput(currentTerms.endDate));
      setConfirmedMonthlyRent(
        data.monthlyRent !== null ? String(data.monthlyRent) : String(currentTerms.monthlyRent),
      );
      setConfirmedDepositAmount(
        data.depositAmount !== null
          ? String(data.depositAmount)
          : String(currentTerms.depositAmount),
      );
    } catch {
      setExtractionFailed(true);
      setExtracted(null);
      setConfirmedStartDate(toDateInput(currentTerms.startDate));
      setConfirmedEndDate(toDateInput(currentTerms.endDate));
      setConfirmedMonthlyRent(String(currentTerms.monthlyRent));
      setConfirmedDepositAmount(String(currentTerms.depositAmount));
    } finally {
      setStep('confirming');
    }
  };

  const confirmedValid =
    confirmedStartDate.length === 10 &&
    confirmedEndDate.length === 10 &&
    confirmedEndDate > confirmedStartDate &&
    Number(confirmedMonthlyRent) > 0 &&
    Number(confirmedDepositAmount) >= 0;

  const handleConfirmAndFinalize = async () => {
    if (!confirmedValid) return;
    setStep('finalizing');
    setFinalizeError(null);
    try {
      const res = await fetch(`/api/agreements/${agreementId}/finalize`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewedRedFlags,
          confirmedTerms: {
            startDate: confirmedStartDate,
            endDate: confirmedEndDate,
            monthlyRent: Number(confirmedMonthlyRent),
            depositAmount: Number(confirmedDepositAmount),
          },
        }),
      });
      if (!res.ok) {
        let errorMsg = t('agree_fin_err_failed');
        try {
          const errBody = (await res.json()) as { error?: string };
          errorMsg = errBody.error || errorMsg;
        } catch {
          // non-JSON error body
        }
        setFinalizeError(errorMsg);
        setStep('confirming');
        return;
      }
      onFinalized();
    } catch {
      setFinalizeError(t('agree_editor_err_network'));
      setStep('confirming');
    }
  };

  const currentStartRaw = toDateInput(currentTerms.startDate);
  const currentEndRaw = toDateInput(currentTerms.endDate);
  const currentRentRaw = String(currentTerms.monthlyRent);
  const currentDepositRaw = String(currentTerms.depositAmount);

  if (step === 'idle') {
    return (
      <div className="space-y-2 px-4 py-4">
        {checklistItems.map((item) => (
          <div
            key={item.key}
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[11px] font-medium leading-snug ${
              item.passed
                ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-400/25 bg-amber-500/10 text-amber-300'
            }`}
          >
            <div
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                item.passed ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'
              }`}
            >
              {item.passed ? '✓' : '!'}
            </div>
            {item.label}
          </div>
        ))}

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.07)] px-3 py-3">
          <input
            type="checkbox"
            checked={reviewedRedFlags}
            onChange={(e) => setReviewedRedFlags(e.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-500"
          />
          <span className="text-[11px] leading-relaxed text-white/55">{t('agree_fin_ack')}</span>
        </label>

        <button
          type="button"
          onClick={() => {
            void handleStartFinalize();
          }}
          disabled={checklistBlocked}
          className="w-full rounded-xl bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-3 text-sm font-semibold text-[#1C2740] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t('agree_fin_send_btn')}
        </button>
      </div>
    );
  }

  if (step === 'extracting') {
    return (
      <div className="px-4 py-6">
        <div className="flex items-center gap-3 rounded-xl border border-[rgba(196,154,60,0.22)] bg-[rgba(196,154,60,0.06)] px-4 py-5">
          <svg className="h-4 w-4 shrink-0 animate-spin text-[#C49A3C]" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <div>
            <p className="text-[11px] font-semibold text-[#C49A3C]">{t('agree_fin_extracting_title')}</p>
            <p className="mt-0.5 text-[10px] text-[#C49A3C]/70">{t('agree_fin_extracting_desc')}</p>
          </div>
        </div>
      </div>
    );
  }

  const extractedStartRaw = extracted?.startDate ?? null;
  const extractedEndRaw = extracted?.endDate ?? null;
  const extractedRentRaw =
    extracted?.monthlyRent !== null && extracted?.monthlyRent !== undefined
      ? String(extracted.monthlyRent)
      : null;
  const extractedDepositRaw =
    extracted?.depositAmount !== null && extracted?.depositAmount !== undefined
      ? String(extracted.depositAmount)
      : null;

  const sharedFieldLabels = {
    differsLabel: t('agree_fin_differs'),
    matchesLabel: t('agree_fin_matches'),
    unknownLabel: t('agree_fin_unknown'),
  };

  return (
    <div className="space-y-3 px-4 py-4">
      {extractionFailed ? (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2.5 text-[11px]">
          <p className="font-semibold text-[#E8B84B]">{t('agree_fin_extract_failed_title')}</p>
          <p className="mt-0.5 text-[#E8B84B]/70">{t('agree_fin_extract_failed_desc')}</p>
        </div>
      ) : (
        <div className="rounded-xl border border-[rgba(196,154,60,0.22)] bg-[rgba(196,154,60,0.06)] px-3 py-2.5 text-[11px]">
          <p className="font-semibold text-[#C49A3C]">{t('agree_fin_review_title')}</p>
          <p className="mt-0.5 text-[#C49A3C]/70">{t('agree_fin_review_desc')}</p>
        </div>
      )}

      <div className="space-y-2">
        <TermField
          {...sharedFieldLabels}
          label={t('agree_fin_start_date')}
          currentRaw={currentStartRaw}
          extractedRaw={extractedStartRaw}
          inputType="date"
          value={confirmedStartDate}
          onChange={setConfirmedStartDate}
          systemHasLabel={t('agree_fin_system_has', { value: currentStartRaw })}
        />
        <TermField
          {...sharedFieldLabels}
          label={t('agree_fin_end_date')}
          currentRaw={currentEndRaw}
          extractedRaw={extractedEndRaw}
          inputType="date"
          value={confirmedEndDate}
          onChange={setConfirmedEndDate}
          systemHasLabel={t('agree_fin_system_has', { value: currentEndRaw })}
        />
        <TermField
          {...sharedFieldLabels}
          label={t('agree_fin_monthly_rent')}
          currentRaw={currentRentRaw}
          extractedRaw={extractedRentRaw}
          inputType="number"
          value={confirmedMonthlyRent}
          onChange={setConfirmedMonthlyRent}
          prefix="RM"
          systemHasLabel={t('agree_fin_system_has', { value: `RM ${currentRentRaw}` })}
        />
        <TermField
          {...sharedFieldLabels}
          label={t('agree_fin_security_deposit')}
          currentRaw={currentDepositRaw}
          extractedRaw={extractedDepositRaw}
          inputType="number"
          value={confirmedDepositAmount}
          onChange={setConfirmedDepositAmount}
          prefix="RM"
          systemHasLabel={t('agree_fin_system_has', { value: `RM ${currentDepositRaw}` })}
        />
      </div>

      {finalizeError && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2.5 text-[11px] text-rose-300">
          {finalizeError}
        </div>
      )}

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            setStep('idle');
            setFinalizeError(null);
          }}
          disabled={step === 'finalizing'}
          className="flex-1 rounded-xl border border-white/10 py-2.5 text-[11px] font-medium text-white/55 transition-colors hover:bg-white/5 disabled:opacity-40"
        >
          {t('agree_fin_back')}
        </button>
        <button
          type="button"
          onClick={() => {
            void handleConfirmAndFinalize();
          }}
          disabled={!confirmedValid || step === 'finalizing'}
          className="flex-1 rounded-xl bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2.5 text-sm font-semibold text-[#1C2740] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {step === 'finalizing' ? t('agree_fin_finalizing') : t('agree_fin_confirm_btn')}
        </button>
      </div>
    </div>
  );
}
