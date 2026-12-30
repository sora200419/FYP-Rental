'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { localeFor } from '@/lib/i18n';
import { signatureProofFileHref } from '@/lib/privateFiles';

interface SignatureProofSummary {
  id: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  status: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string | null;
  createdAt: Date | string;
  reviewedAt?: Date | string | null;
}

interface Props {
  agreementId: string;
  proof: SignatureProofSummary | null;
  tenantName: string;
}

export default function LandlordAgreementSignatureProofReview({
  agreementId,
  proof,
  tenantName,
}: Props) {
  const { t, lang } = useT();
  const locale = localeFor(lang);
  const router = useRouter();
  const [mode, setMode] = useState<'idle' | 'rejecting'>('idle');
  const [rejectionReason, setRejectionReason] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!proof) {
    return (
      <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/40">
          {t('agree_sig_review_title')}
        </h2>
        <div className="rounded-xl border border-dashed border-[rgba(196,154,60,0.15)] px-4 py-5 text-sm text-white/50">
          {t('agree_sig_review_empty', { tenantName })}
        </div>
      </div>
    );
  }

  const handleReview = async (action: 'APPROVE' | 'REJECT') => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/agreements/${agreementId}/signature-proof/${proof.id}/review`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            action === 'APPROVE' ? { action } : { action, rejectionReason },
          ),
        },
      );

      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? t('agree_resp_err_generic'));
        return;
      }

      router.refresh();
    } catch {
      setError(t('agree_editor_err_network'));
    } finally {
      setIsLoading(false);
    }
  };

  const proofStatusLabel =
    proof.status === 'APPROVED'
      ? t('agree_sig_status_APPROVED')
      : proof.status === 'REJECTED'
        ? t('agree_sig_status_REJECTED')
        : t('agree_sig_status_UNDER_REVIEW');

  return (
    <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-white/40">
            {t('agree_sig_review_title')}
          </h2>
          <p className="mt-2 text-sm text-white/60">{t('agree_sig_review_subtitle')}</p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
            proof.status === 'APPROVED'
              ? 'bg-[rgba(74,222,128,0.1)] text-[#4ade80] ring-1 ring-inset ring-[rgba(74,222,128,0.25)]'
              : proof.status === 'REJECTED'
                ? 'bg-[rgba(248,113,113,0.1)] text-[#f87171] ring-1 ring-inset ring-[rgba(248,113,113,0.25)]'
                : 'bg-[rgba(196,154,60,0.1)] text-[#C49A3C] ring-1 ring-inset ring-[rgba(196,154,60,0.2)]'
          }`}
        >
          {proofStatusLabel}
        </span>
      </div>

      <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-white/[0.03] px-4 py-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-white">{proof.originalName}</p>
            <p className="mt-1 text-xs text-white/50">
              {t('agree_sig_uploaded_on', {
                date: new Date(proof.createdAt).toLocaleString(locale, {
                  timeZone: 'Asia/Kuala_Lumpur',
                }),
              })}
            </p>
            <p className="mt-1 text-xs text-white/50">
              {(proof.fileSize / (1024 * 1024)).toFixed(2)} MB · {proof.mimeType}
            </p>
            {proof.rejectionReason && (
              <p className="mt-2 text-xs text-[#f87171]">
                <span className="font-semibold">{t('agree_sig_review_last_reject')}</span>{' '}
                {proof.rejectionReason}
              </p>
            )}
          </div>
          <a
            href={signatureProofFileHref(proof.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 rounded-lg border border-white/10 bg-[#1C2740] px-3 py-2 text-xs font-semibold text-white/70 transition-colors hover:bg-white/5"
          >
            {t('agree_sig_open_file')}
          </a>
        </div>
      </div>

      {proof.status === 'UNDER_REVIEW' && mode === 'idle' && (
        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={() => {
              void handleReview('APPROVE');
            }}
            disabled={isLoading}
            className="flex-1 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:opacity-50"
          >
            {isLoading ? t('agree_resp_processing') : t('agree_sig_review_approve_btn')}
          </button>
          <button
            type="button"
            onClick={() => setMode('rejecting')}
            disabled={isLoading}
            className="flex-1 rounded-lg border border-[rgba(248,113,113,0.25)] px-4 py-2.5 text-sm font-semibold text-[#f87171] transition-colors hover:bg-[rgba(248,113,113,0.08)]"
          >
            {t('agree_sig_review_reject_btn')}
          </button>
        </div>
      )}

      {proof.status === 'UNDER_REVIEW' && mode === 'rejecting' && (
        <div className="mt-4 space-y-3">
          <textarea
            value={rejectionReason}
            onChange={(event) => setRejectionReason(event.target.value)}
            rows={3}
            placeholder={t('agree_sig_review_reject_ph')}
            className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(248,113,113,0.5)] focus:outline-none"
          />
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                setMode('idle');
                setRejectionReason('');
                setError(null);
              }}
              disabled={isLoading}
              className="flex-1 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-semibold text-white/70 transition-colors hover:bg-white/5"
            >
              {t('common_cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                void handleReview('REJECT');
              }}
              disabled={isLoading || rejectionReason.trim().length < 10}
              className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
            >
              {isLoading ? t('auth_sending') : t('agree_sig_review_send_reject')}
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-[#f87171]">{error}</p>}
    </div>
  );
}
