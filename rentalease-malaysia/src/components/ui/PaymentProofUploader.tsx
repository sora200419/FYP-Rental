'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { safeParseJson } from '@/lib/safeJson';
import { useToast } from './ToastProvider';
import { ProofThumbnail, type ProofItemLike } from './proof/ProofThumbnail';

interface Props {
  paymentId: string;
  currentStatus: string;
  rejectionReason?: string | null;
  existingProofs: ProofItemLike[];
}

export default function PaymentProofUploader({
  paymentId,
  currentStatus,
  rejectionReason,
  existingProofs,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useT();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);

    const localPreview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    previewUrlRef.current = localPreview;
    setPreview(localPreview);
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await fetch(`/api/payments/${paymentId}/proof`, { method: 'POST', body: formData });
      if (!response.ok) {
        const result = await safeParseJson<{ error?: string }>(response);
        throw new Error(result?.error ?? t('pay_up_err'));
      }
      toast.success(t('pay_up_toast_ok'));
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('pay_up_err');
      setError(msg);
      toast.error(msg);
    } finally {
      if (localPreview) {
        URL.revokeObjectURL(localPreview);
        if (previewUrlRef.current === localPreview) previewUrlRef.current = null;
      }
      setPreview(null);
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (currentStatus === 'WAIVED') {
    return <p className="text-white/50 text-sm">{t('pay_up_waived')}</p>;
  }

  if (currentStatus === 'PAID') {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-[#4ade80] text-sm font-medium">
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span>{t('pay_up_verified')}</span>
        </div>
        {existingProofs.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {existingProofs.map((proof) => (
              <ProofThumbnail key={proof.id} proof={proof} alt={t('pay_up_alt')} />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {currentStatus === 'PENDING' && rejectionReason && (
        <div className="bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.25)] rounded-lg px-4 py-3">
          <p className="text-[#f87171] text-sm font-semibold mb-1">{t('pay_up_rejected')}</p>
          <p className="text-[#f87171] text-xs">{rejectionReason}</p>
        </div>
      )}

      {currentStatus === 'UNDER_REVIEW' && (
        <p className="text-[#E8B84B] text-sm">{t('pay_up_submitted')}</p>
      )}

      {existingProofs.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {existingProofs.map((proof) => (
            <ProofThumbnail key={proof.id} proof={proof} alt={t('pay_up_alt')} />
          ))}
        </div>
      )}

      {preview && (
        <div className="relative w-16 h-16 rounded-lg overflow-hidden border border-[rgba(196,154,60,0.2)] opacity-60">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={t('pay_up_uploading')} className="w-full h-full object-cover" />
          <div className="absolute inset-0 flex items-center justify-center bg-black/20">
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          </div>
        </div>
      )}

      <div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
          id={`proof-upload-${paymentId}`}
        />
        <label
          htmlFor={`proof-upload-${paymentId}`}
          className={`inline-flex items-center gap-2 text-sm font-medium px-4 py-2 rounded-lg border transition-colors cursor-pointer ${
            isUploading
              ? 'border-white/5 text-white/40 cursor-not-allowed bg-white/[0.03]'
              : 'border-[rgba(196,154,60,0.2)] text-[#C49A3C] hover:bg-[rgba(196,154,60,0.06)] bg-[#1C2740]'
          }`}
        >
          {isUploading ? (
            <>
              <span className="w-4 h-4 border-2 border-[#C49A3C] border-t-transparent rounded-full animate-spin" />
              {t('pay_up_uploading')}
            </>
          ) : (
            existingProofs.length > 0 ? t('pay_up_replace') : t('pay_up_btn')
          )}
        </label>
      </div>

      {error && <p className="text-[#f87171] text-xs">{error}</p>}
    </div>
  );
}
