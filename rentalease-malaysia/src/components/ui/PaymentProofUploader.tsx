'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { safeParseJson } from '@/lib/safeJson';
import { useToast } from './ToastProvider';

interface ExistingProof {
  id: string;
  imageUrl: string;
  isPdf?: boolean;
}

interface Props {
  paymentId: string;
  // Status tells the uploader what UI to show — PENDING/LATE shows upload,
  // UNDER_REVIEW shows "proof submitted", PAID shows "verified", WAIVED shows
  // that nothing is owed
  currentStatus: string;
  rejectionReason?: string | null;
  existingProofs: ExistingProof[];
}

export default function PaymentProofUploader({
  paymentId,
  currentStatus,
  rejectionReason,
  existingProofs,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }

    // The server keeps exactly one proof per payment, so a new upload replaces
    // the previous one. Show a local preview while it uploads (images only).
    const localPreview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    previewUrlRef.current = localPreview;
    setPreviews(localPreview ? [localPreview] : []);
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      // Don't set Content-Type — the browser adds the multipart boundary.
      const response = await fetch(`/api/payments/${paymentId}/proof`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const result = await safeParseJson<{ error?: string }>(response);
        throw new Error(result?.error ?? 'Upload failed');
      }

      toast.success('Payment proof uploaded for landlord review.');
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      if (localPreview) {
        URL.revokeObjectURL(localPreview);
        if (previewUrlRef.current === localPreview) {
          previewUrlRef.current = null;
        }
      }
      setPreviews([]);
      setIsUploading(false);
      // Reset the file input so the same file can be selected again if needed
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // WAIVED — the landlord (or a termination) waived this instalment
  if (currentStatus === 'WAIVED') {
    return (
      <p className="text-white/50 text-sm">
        This payment was waived — no proof is required.
      </p>
    );
  }

  // PAID — show verified state with the submitted proof thumbnails
  if (currentStatus === 'PAID') {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-[#4ade80] text-sm font-medium">
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span>Payment verified by landlord</span>
        </div>
        {existingProofs.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {existingProofs.map((proof) => (
              <a
                key={proof.id}
                href={proof.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="relative block w-16 h-16 rounded-lg overflow-hidden border border-[rgba(196,154,60,0.15)] hover:opacity-80 transition-opacity"
              >
                <ProofThumbnail url={proof.imageUrl} isPdf={proof.isPdf} />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Show rejection reason prominently if the landlord rejected */}
      {currentStatus === 'PENDING' && rejectionReason && (
        <div className="bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.25)] rounded-lg px-4 py-3">
          <p className="text-[#f87171] text-sm font-semibold mb-1">
            Proof rejected — please re-upload
          </p>
          <p className="text-[#f87171] text-xs">{rejectionReason}</p>
        </div>
      )}

      {/* Already submitted indicator */}
      {currentStatus === 'UNDER_REVIEW' && (
        <div className="flex items-center gap-2 text-[#E8B84B] text-sm">
          <span>Proof submitted — awaiting landlord verification</span>
        </div>
      )}

      {/* Existing proof thumbnails */}
      {existingProofs.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {existingProofs.map((proof) => (
            <a
              key={proof.id}
              href={proof.imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="relative block w-16 h-16 rounded-lg overflow-hidden border border-[rgba(196,154,60,0.15)] hover:opacity-80 transition-opacity"
            >
              <ProofThumbnail url={proof.imageUrl} isPdf={proof.isPdf} />
            </a>
          ))}
        </div>
      )}

      {/* Upload previews while uploading */}
      {previews.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {previews.map((src, i) => (
            <div
              key={i}
              className="relative w-16 h-16 rounded-lg overflow-hidden border border-[rgba(196,154,60,0.2)] opacity-60"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt="Uploading..."
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload button */}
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
              Uploading…
            </>
          ) : (
            <>
              {existingProofs.length > 0
                ? 'Replace proof'
                : 'Upload payment proof'}
            </>
          )}
        </label>
      </div>

      {error && <p className="text-[#f87171] text-xs">{error}</p>}
    </div>
  );
}

// Proofs may be images or PDFs (bank statements) streamed via /api/files/*.
// Use plain <img> so browser session cookies are included with the request.
function ProofThumbnail({ url, isPdf }: { url: string; isPdf?: boolean }) {
  if (isPdf) {
    return (
      <span className="flex h-full w-full items-center justify-center bg-white/[0.04] text-[10px] font-semibold text-[#C49A3C]">
        PDF
      </span>
    );
  }
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img src={url} alt="Payment proof" className="h-full w-full object-cover" />
  );
}
