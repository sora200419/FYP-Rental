'use client';

import { useRef, useState } from 'react';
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
  status: 'PENDING_SIGNATURE_PROOF' | 'SIGNED';
  proofs: SignatureProofSummary[];
  isCorporate?: boolean;
  signerLabel?: string;
}

const ACCEPTED_FILE_TYPES = '.pdf,.jpg,.jpeg,.png,.heic,.heif';

export default function TenantAgreementSignatureProofUploader({
  agreementId,
  status,
  proofs,
  isCorporate = false,
  signerLabel = 'authorized signatory',
}: Props) {
  const { t, lang } = useT();
  const locale = localeFor(lang);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latestProof = proofs[0] ?? null;
  const canUpload =
    status === 'PENDING_SIGNATURE_PROOF' &&
    (!latestProof || latestProof.status === 'REJECTED');

  const handleUpload = async () => {
    if (!file) return;
    setIsUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(`/api/agreements/${agreementId}/signature-proof`, {
        method: 'POST',
        body: formData,
      });

      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? t('agree_sig_err_upload'));
        return;
      }

      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      router.refresh();
    } catch {
      setError(t('agree_editor_err_network'));
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] p-6">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-white/40">
            {t('agree_sig_title')}
          </h2>
          <p className="mt-2 text-sm text-white/60">{t('agree_sig_subtitle')}</p>
          {isCorporate && (
            <p className="mt-2 text-xs text-[#C49A3C]">
              {t('agree_sig_corp_note', { signerLabel })}
            </p>
          )}
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
            status === 'SIGNED'
              ? 'bg-[rgba(74,222,128,0.1)] text-[#4ade80] ring-1 ring-inset ring-[rgba(74,222,128,0.25)]'
              : latestProof?.status === 'UNDER_REVIEW'
                ? 'bg-[rgba(196,154,60,0.1)] text-[#C49A3C] ring-1 ring-inset ring-[rgba(196,154,60,0.2)]'
                : latestProof?.status === 'REJECTED'
                  ? 'bg-[rgba(248,113,113,0.1)] text-[#f87171] ring-1 ring-inset ring-[rgba(248,113,113,0.25)]'
                  : 'bg-[rgba(251,191,36,0.08)] text-[#E8B84B] ring-1 ring-inset ring-[rgba(251,191,36,0.25)]'
          }`}
        >
          {status === 'SIGNED'
            ? t('agree_sig_badge_approved')
            : latestProof?.status === 'UNDER_REVIEW'
              ? t('agree_sig_badge_pending')
              : latestProof?.status === 'REJECTED'
                ? t('agree_sig_badge_rejected')
                : t('agree_sig_badge_required')}
        </span>
      </div>

      {!latestProof && status === 'PENDING_SIGNATURE_PROOF' && (
        <div className="mb-4 rounded-xl border border-[rgba(251,191,36,0.25)] bg-[rgba(251,191,36,0.08)] px-4 py-4">
          <p className="text-sm font-semibold text-[#E8B84B]">{t('agree_sig_callout_done_title')}</p>
          <p className="mt-1 text-xs leading-relaxed text-[#E8B84B]">
            {t('agree_sig_callout_done_desc')}
          </p>
          {isCorporate && (
            <p className="mt-2 text-xs leading-relaxed text-[#E8B84B]">
              {t('agree_sig_corp_note', { signerLabel })}
            </p>
          )}
        </div>
      )}

      {latestProof?.status === 'UNDER_REVIEW' && (
        <div className="mb-4 rounded-xl border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-4 py-4">
          <p className="text-sm font-semibold text-[#C49A3C]">
            {t('agree_sig_callout_submitted_title')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#C49A3C]">
            {t('agree_sig_callout_submitted_desc')}
          </p>
        </div>
      )}

      {latestProof?.status === 'REJECTED' && (
        <div className="mb-4 rounded-xl border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-4 py-4">
          <p className="text-sm font-semibold text-[#f87171]">
            {t('agree_sig_callout_reupload_title')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#f87171]">
            {t('agree_sig_callout_reupload_desc')}
          </p>
          {latestProof.rejectionReason && (
            <p className="mt-2 text-xs text-[#f87171]">
              <span className="font-semibold">{t('agree_sig_reason_label')}</span>{' '}
              {latestProof.rejectionReason}
            </p>
          )}
        </div>
      )}

      {latestProof && (
        <div className="mb-4 rounded-xl border border-[rgba(196,154,60,0.15)] bg-white/[0.03] px-4 py-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-white">{t('agree_sig_latest_file')}</p>
              <p className="mt-1 text-xs text-white/50">
                {latestProof.originalName} · {(latestProof.fileSize / (1024 * 1024)).toFixed(2)} MB
              </p>
              <p className="mt-1 text-xs text-white/50">
                {t('agree_sig_uploaded_on', {
                  date: new Date(latestProof.createdAt).toLocaleString(locale, {
                    timeZone: 'Asia/Kuala_Lumpur',
                  }),
                })}
              </p>
              {latestProof.reviewedAt && (
                <p className="mt-1 text-xs text-white/50">
                  {t('agree_sig_reviewed_on', {
                    date: new Date(latestProof.reviewedAt).toLocaleString(locale, {
                      timeZone: 'Asia/Kuala_Lumpur',
                    }),
                  })}
                </p>
              )}
            </div>
            <a
              href={signatureProofFileHref(latestProof.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-lg border border-white/10 bg-[#1C2740] px-3 py-2 text-xs font-semibold text-white/70 transition-colors hover:bg-white/5"
            >
              {t('agree_sig_open_file')}
            </a>
          </div>
        </div>
      )}

      {canUpload && (
        <div className="space-y-3">
          {!file ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="w-full rounded-xl border border-dashed border-white/10 px-4 py-4 text-sm font-medium text-white/60 transition-colors hover:border-[rgba(196,154,60,0.5)] hover:text-[#C49A3C]"
            >
              {t('agree_sig_upload_label')}
            </button>
          ) : (
            <div className="rounded-xl border border-[rgba(196,154,60,0.15)] px-4 py-4">
              <p className="text-sm font-semibold text-white">{file.name}</p>
              <p className="mt-1 text-xs text-white/50">
                {(file.size / (1024 * 1024)).toFixed(2)} MB
              </p>
              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = '';
                    setError(null);
                  }}
                  disabled={isUploading}
                  className="flex-1 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-semibold text-white/70 transition-colors hover:bg-white/5"
                >
                  {t('common_cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleUpload();
                  }}
                  disabled={isUploading}
                  className="flex-1 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2.5 text-sm font-semibold text-[#1C2740] transition-colors hover:opacity-90 disabled:opacity-50"
                >
                  {isUploading ? t('stamp_cert_uploading') : t('agree_sig_submit_btn')}
                </button>
              </div>
            </div>
          )}

          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_FILE_TYPES}
            className="hidden"
            onChange={(event) => {
              const selected = event.target.files?.[0] ?? null;
              setFile(selected);
              setError(null);
            }}
          />

          <p className="text-xs text-white/50">{t('agree_sig_formats_hint')}</p>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-[#f87171]">{error}</p>}
    </div>
  );
}
