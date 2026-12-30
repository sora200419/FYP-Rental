'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from './ToastProvider';
import { useT } from '@/components/providers/LanguageProvider';
import { safeParseJson } from '@/lib/safeJson';

interface ExistingProof {
  id: string;
  imageUrl: string;
  isPdf?: boolean;
}

interface Props {
  tenancyId: string;
  depositStatus: string; // PENDING | UNDER_REVIEW | PAID | REJECTED
  depositRejectionReason?: string | null;
  existingProofs: ExistingProof[];
  depositAmount: string; // pre-formatted RM string
  depositAmountNumber?: number;
}

function ProofTile({
  proof,
  borderClass,
  alt,
}: {
  proof: ExistingProof;
  borderClass: string;
  alt: string;
}) {
  return (
    <a
      href={proof.imageUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`relative block w-16 h-16 rounded-lg overflow-hidden border ${borderClass} hover:opacity-80 transition-opacity`}
    >
      {proof.isPdf ? (
        <span className="flex h-full w-full items-center justify-center bg-white/[0.04] text-[10px] font-semibold text-[#C49A3C]">
          PDF
        </span>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={proof.imageUrl}
          alt={alt}
          className="h-full w-full object-cover"
        />
      )}
    </a>
  );
}

export default function DepositProofUploader({
  tenancyId,
  depositStatus,
  depositRejectionReason,
  existingProofs,
  depositAmount,
  depositAmountNumber,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (preview) URL.revokeObjectURL(preview);
    setFile(selected);
    setPreview(selected.type.startsWith('image/') ? URL.createObjectURL(selected) : null);
    setError(null);
  };

  const handleUpload = async () => {
    if (!file) return;
    setIsUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`/api/tenancies/${tenancyId}/deposit-proof`, {
        method: 'POST',
        body: formData,
      });

      const result = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        const msg = result?.error ?? t('dep_up_err');
        setError(msg);
        toast.error(msg);
        return;
      }

      if (preview) URL.revokeObjectURL(preview);
      setFile(null);
      setPreview(null);
      if (inputRef.current) inputRef.current.value = '';
      toast.success(t('dep_up_submitted'));
      router.refresh();
    } catch {
      const msg = t('dep_up_err');
      setError(msg);
      toast.error(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleCancel = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  if (depositAmountNumber !== undefined && depositAmountNumber <= 0) {
    return (
      <div className="bg-white/[0.04] border border-white/10 rounded-xl p-4">
        <p className="text-sm font-semibold text-white/80">{t('dep_zero_title')}</p>
        <p className="text-xs text-white/40 mt-1">
          {t('dep_up_zero_desc')}
        </p>
      </div>
    );
  }

  // ── PAID ──────────────────────────────────────────────────────────────────
  if (depositStatus === 'PAID') {
    return (
      <div className="bg-[rgba(74,222,128,0.08)] border border-[rgba(74,222,128,0.25)] rounded-xl p-4">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-[#4ade80] font-bold text-sm">
            {t('dep_up_confirmed')}
          </span>
          <span className="text-xs text-white/40">{depositAmount}</span>
        </div>
        {existingProofs.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {existingProofs.map((p) => (
              <ProofTile key={p.id} proof={p} borderClass="border-[rgba(74,222,128,0.25)]" alt={t('dep_up_proof_alt')} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── UNDER REVIEW / PENDING / REJECTED ────────────────────────────────────
  return (
    <div className="space-y-3">
      {depositStatus === 'UNDER_REVIEW' && (
        <div className="bg-[rgba(196,154,60,0.06)] border border-[rgba(196,154,60,0.2)] rounded-xl p-4">
          <p className="text-[#C49A3C] text-sm font-semibold mb-2">
            {t('dep_up_submitted')}
          </p>
          {existingProofs.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {existingProofs.map((p) => (
                <ProofTile key={p.id} proof={p} borderClass="border-[rgba(196,154,60,0.2)]" alt={t('dep_up_proof_alt')} />
              ))}
            </div>
          )}
        </div>
      )}

      {depositStatus === 'REJECTED' && depositRejectionReason && (
        <div className="bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.25)] rounded-lg px-4 py-3">
          <p className="text-[#f87171] text-sm font-semibold">
            {t('dep_up_rejected')}
          </p>
          <p className="text-[#f87171] text-xs mt-1">{depositRejectionReason}</p>
        </div>
      )}

      {/* Preview of selected file */}
      {file && (
        <div className="flex items-center gap-3">
          {preview ? (
            <div className="relative w-20 h-20 rounded-lg overflow-hidden border border-white/10 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview}
                alt={t('dep_up_preview_alt')}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-[rgba(196,154,60,0.2)] bg-white/[0.04] text-xs font-semibold text-[#C49A3C] shrink-0">
              PDF
            </div>
          )}
          <p className="text-xs text-white/60 truncate">{file.name}</p>
        </div>
      )}

      {!file ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-2 border border-dashed border-white/10 rounded-lg px-4 py-3 text-sm text-white/50 hover:border-[rgba(196,154,60,0.5)] hover:text-[#C49A3C] transition-colors w-full justify-center"
        >
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
            />
          </svg>
          {depositStatus === 'UNDER_REVIEW'
            ? t('dep_up_replace')
            : t('dep_up_upload_btn', { amount: depositAmount })}
        </button>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleUpload()}
            disabled={isUploading}
            className="flex-1 bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 disabled:opacity-50 text-[#1C2740] text-sm font-semibold py-2 rounded-lg transition-colors"
          >
            {isUploading ? t('dep_uploading') : t('dep_up_submit')}
          </button>
          <button
            type="button"
            onClick={handleCancel}
            disabled={isUploading}
            className="flex-1 border border-white/10 text-white/60 hover:bg-white/5 text-sm font-semibold py-2 rounded-lg transition-colors"
          >
            {t('common_cancel')}
          </button>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={handleFileChange}
      />

      {error && <p className="text-[#f87171] text-xs">{error}</p>}
    </div>
  );
}
