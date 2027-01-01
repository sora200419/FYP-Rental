'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { formatDateTimeMY, formatFileSize } from '@/lib/format';
import { signatureProofFileHref } from '@/lib/privateFiles';
import { ApproveRejectControls } from './proof/ApproveRejectControls';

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

const BADGE_CLS: Record<SignatureProofSummary['status'], string> = {
  APPROVED: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80] ring-1 ring-inset ring-[rgba(74,222,128,0.25)]',
  REJECTED: 'bg-[rgba(248,113,113,0.1)] text-[#f87171] ring-1 ring-inset ring-[rgba(248,113,113,0.25)]',
  UNDER_REVIEW: 'bg-[rgba(196,154,60,0.1)] text-[#C49A3C] ring-1 ring-inset ring-[rgba(196,154,60,0.2)]',
};

export default function LandlordAgreementSignatureProofReview({
  agreementId,
  proof,
  tenantName,
}: Props) {
  const { t, lang } = useT();
  const router = useRouter();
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

  const handleReview = async (action: 'APPROVE' | 'REJECT', reason?: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/agreements/${agreementId}/signature-proof/${proof.id}/review`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action === 'APPROVE' ? { action } : { action, rejectionReason: reason }),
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
        <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE_CLS[proof.status]}`}>
          {proofStatusLabel}
        </span>
      </div>

      <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-white/[0.03] px-4 py-4 mb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-white">{proof.originalName}</p>
            <p className="mt-1 text-xs text-white/50">
              {t('agree_sig_uploaded_on', { date: formatDateTimeMY(proof.createdAt, lang) })}
            </p>
            <p className="mt-1 text-xs text-white/50">
              {formatFileSize(proof.fileSize)} · {proof.mimeType}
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

      {proof.status === 'UNDER_REVIEW' && (
        <ApproveRejectControls
          isLoading={isLoading}
          approveLabel={t('agree_sig_review_approve_btn')}
          processingLabel={t('agree_resp_processing')}
          rejectLabel={t('agree_sig_review_reject_btn')}
          cancelLabel={t('common_cancel')}
          sendRejectLabel={t('agree_sig_review_send_reject')}
          sendingLabel={t('auth_sending')}
          rejectPlaceholder={t('agree_sig_review_reject_ph')}
          onApprove={() => void handleReview('APPROVE')}
          onReject={(reason) => void handleReview('REJECT', reason)}
          onCancelReject={() => setError(null)}
        />
      )}

      {error && <p className="mt-3 text-sm text-[#f87171]">{error}</p>}
    </div>
  );
}
