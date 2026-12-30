'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';

interface Props {
  agreementId: string;
  currentVersion?: number;
  isCorporate?: boolean;
  signerLabel?: string;
}

type Mode = 'idle' | 'signing' | 'requesting_changes';

type ChangeRequestDraft = {
  category: string;
  requestedChange: string;
  reason: string;
  note: string;
};

const EMPTY_REQUEST: ChangeRequestDraft = {
  category: 'Rent and payments',
  requestedChange: '',
  reason: '',
  note: '',
};

const CATEGORY_OPTIONS = [
  { value: 'Rent and payments', labelKey: 'agree_resp_cat_rent' },
  { value: 'Deposit terms', labelKey: 'agree_resp_cat_deposit' },
  { value: 'Notice period', labelKey: 'agree_resp_cat_notice' },
  { value: 'House rules', labelKey: 'agree_resp_cat_house_rules' },
  { value: 'Repairs and maintenance', labelKey: 'agree_resp_cat_repairs' },
  { value: 'Utilities and services', labelKey: 'agree_resp_cat_utilities' },
  { value: 'Occupancy and guests', labelKey: 'agree_resp_cat_occupancy' },
  { value: 'Other clause', labelKey: 'agree_resp_cat_other' },
] as const;

export default function TenantAgreementActions({
  agreementId,
  currentVersion = 1,
  isCorporate = false,
  signerLabel = 'authorized signatory',
}: Props) {
  const { t } = useT();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('idle');
  const [acknowledged, setAcknowledged] = useState(false);
  const [generalNote, setGeneralNote] = useState('');
  const [changeRequests, setChangeRequests] = useState<ChangeRequestDraft[]>([EMPTY_REQUEST]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const hasValidChangeRequest = changeRequests.some(
    (request) =>
      request.category.trim() &&
      request.requestedChange.trim().length >= 5 &&
      request.reason.trim().length >= 5,
  );

  const handleAccept = async () => {
    if (!acknowledged) return;
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/agreements/${agreementId}/respond`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'SIGN', signedAcknowledged: true }),
      });

      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error || t('agree_resp_err_generic'));
        return;
      }

      setSuccess(t('agree_resp_signed_ok'));
      router.refresh();
    } catch {
      setError(t('agree_editor_err_network'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestChanges = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/agreements/${agreementId}/respond`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REQUEST_CHANGES',
          negotiationNotes: generalNote,
          changeRequests,
        }),
      });

      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error || t('agree_resp_err_generic'));
        return;
      }

      setSuccess(t('agree_resp_req_ok'));
      router.refresh();
    } catch {
      setError(t('agree_editor_err_network'));
    } finally {
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] px-5 py-4">
        <svg className="h-5 w-5 shrink-0 text-[#4ade80]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
        <p className="text-sm font-medium text-[#4ade80]">{success}</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-6">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-white/50">
            {t('agree_resp_title')}
          </h2>
          <p className="mt-2 text-sm text-white/60">
            {t('agree_resp_subtitle', { version: currentVersion })}
          </p>
        </div>
      </div>

      {mode === 'idle' && (
        <div>
          <div className="mb-5 rounded-xl border border-[rgba(196,154,60,0.15)] bg-white/[0.03] px-4 py-4">
            <p className="text-sm font-semibold text-white">{t('agree_resp_idle_title')}</p>
            <p className="mt-1 text-xs leading-relaxed text-white/60">{t('agree_resp_idle_desc')}</p>
            {isCorporate && (
              <p className="mt-2 text-xs leading-relaxed text-[#C49A3C]">{t('agree_resp_corp_note')}</p>
            )}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => setMode('signing')}
              className="flex-1 rounded-lg bg-green-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-green-700"
            >
              {isCorporate ? t('agree_resp_sign_corp_btn') : t('agree_resp_sign_btn')}
            </button>
            <button
              type="button"
              onClick={() => setMode('requesting_changes')}
              className="flex-1 rounded-lg border border-white/10 py-3 text-sm font-semibold text-white/60 transition-colors hover:bg-white/5"
            >
              {t('agree_resp_req_btn')}
            </button>
          </div>
        </div>
      )}

      {mode === 'signing' && (
        <div>
          <div className="mb-5 rounded-xl border border-[rgba(251,191,36,0.25)] bg-[rgba(251,191,36,0.08)] px-5 py-4">
            <p className="mb-1 text-sm font-semibold text-[#E8B84B]">{t('agree_resp_sign_step_title')}</p>
            <p className="text-xs leading-relaxed text-[#E8B84B]">{t('agree_resp_sign_step_desc')}</p>
            {isCorporate && (
              <p className="mt-2 text-xs leading-relaxed text-[#E8B84B]">
                {t('agree_resp_sign_corp_desc', { signerLabel })}
              </p>
            )}
          </div>

          <label className="mb-5 flex cursor-pointer items-start gap-3 rounded-xl border border-[rgba(196,154,60,0.15)] bg-white/[0.03] p-4">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-green-600"
            />
            <span className="text-sm leading-relaxed text-white/70">
              {t('agree_resp_sign_ack', { version: currentVersion })}
              {isCorporate ? t('agree_resp_sign_ack_corp_suffix', { signerLabel }) : '.'}
            </span>
          </label>

          {error && <p className="mb-4 text-sm text-[#f87171]">{error}</p>}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                setMode('idle');
                setAcknowledged(false);
                setError(null);
              }}
              disabled={isLoading}
              className="flex-1 rounded-lg border border-white/10 py-3 text-sm font-semibold text-white/60 transition-colors hover:bg-white/5"
            >
              {t('agree_fin_back')}
            </button>
            <button
              type="button"
              onClick={() => {
                void handleAccept();
              }}
              disabled={!acknowledged || isLoading}
              className="flex-1 rounded-lg bg-green-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-white/10"
            >
              {isLoading
                ? t('agree_resp_processing')
                : isCorporate
                  ? t('agree_resp_confirm_sign_corp')
                  : t('agree_resp_confirm_sign')}
            </button>
          </div>
        </div>
      )}

      {mode === 'requesting_changes' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-4 py-4">
            <p className="text-sm font-semibold text-[#C49A3C]">{t('agree_resp_req_title')}</p>
            <p className="mt-1 text-xs leading-relaxed text-[#C49A3C]">{t('agree_resp_req_desc')}</p>
          </div>

          {changeRequests.map((request, index) => (
            <div
              key={index}
              className="space-y-3 rounded-xl border border-[rgba(196,154,60,0.15)] p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-white">
                  {t('agree_resp_req_item', { index: index + 1 })}
                </p>
                {changeRequests.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setChangeRequests((current) =>
                        current.filter((_, currentIndex) => currentIndex !== index),
                      )
                    }
                    className="text-xs font-medium text-[#f87171] hover:opacity-80"
                  >
                    {t('stamp_cert_remove_btn')}
                  </button>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-white/50">
                  {t('agree_resp_cat_label')}
                </label>
                <select
                  value={request.category}
                  onChange={(event) =>
                    setChangeRequests((current) =>
                      current.map((item, currentIndex) =>
                        currentIndex === index ? { ...item, category: event.target.value } : item,
                      ),
                    )
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#1C2740] px-3 py-2 text-sm text-white transition-colors focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
                >
                  {CATEGORY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {t(option.labelKey)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-white/50">
                  {t('agree_resp_change_label')}
                </label>
                <textarea
                  value={request.requestedChange}
                  onChange={(event) =>
                    setChangeRequests((current) =>
                      current.map((item, currentIndex) =>
                        currentIndex === index
                          ? { ...item, requestedChange: event.target.value }
                          : item,
                      ),
                    )
                  }
                  rows={2}
                  placeholder={t('agree_resp_change_ph')}
                  className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-white/50">
                  {t('agree_resp_reason_label')}
                </label>
                <textarea
                  value={request.reason}
                  onChange={(event) =>
                    setChangeRequests((current) =>
                      current.map((item, currentIndex) =>
                        currentIndex === index ? { ...item, reason: event.target.value } : item,
                      ),
                    )
                  }
                  rows={2}
                  placeholder={t('agree_resp_reason_ph')}
                  className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-white/50">
                  {t('agree_resp_opt_note_label')}
                </label>
                <textarea
                  value={request.note}
                  onChange={(event) =>
                    setChangeRequests((current) =>
                      current.map((item, currentIndex) =>
                        currentIndex === index ? { ...item, note: event.target.value } : item,
                      ),
                    )
                  }
                  rows={2}
                  placeholder={t('agree_resp_opt_note_ph')}
                  className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
                />
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={() => setChangeRequests((current) => [...current, { ...EMPTY_REQUEST }])}
            className="text-sm font-medium text-[#C49A3C] hover:opacity-80"
          >
            {t('agree_resp_add_another')}
          </button>

          <div>
            <label className="mb-1 block text-xs font-medium text-white/50">
              {t('agree_resp_general_note_label')}
            </label>
            <textarea
              value={generalNote}
              onChange={(event) => setGeneralNote(event.target.value)}
              rows={3}
              placeholder={t('agree_resp_general_note_ph')}
              className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
            />
          </div>

          {error && <p className="text-sm text-[#f87171]">{error}</p>}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                setMode('idle');
                setError(null);
              }}
              disabled={isLoading}
              className="flex-1 rounded-lg border border-white/10 py-2.5 text-sm font-semibold text-white/60 transition-colors hover:bg-white/5"
            >
              {t('common_cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                void handleRequestChanges();
              }}
              disabled={isLoading || !hasValidChangeRequest}
              className="flex-1 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] py-2.5 text-sm font-semibold text-[#1C2740] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {isLoading ? t('auth_sending') : t('agree_resp_send_req_btn')}
            </button>
          </div>
        </div>
      )}

      {error && mode === 'idle' && <p className="mt-3 text-sm text-[#f87171]">{error}</p>}
    </div>
  );
}
