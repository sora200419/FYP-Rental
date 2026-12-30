'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import {
  calculateLateStampingPenalty,
  calculateMalaysianStampDuty,
  getStampingDeadlineInfo,
} from '@/lib/stampDuty';
import { safeParseJson } from '@/lib/safeJson';

interface Props {
  agreementId: string;
  signedAtIso: string;
  monthlyRent: number;
  durationMonths: number;
  canRemove: boolean;
  initialCertificateUrl: string | null;
  initialSha256: string | null;
  initialReference: string | null;
  initialDutyPaidAmount: number | null;
  initialStampedAtIso: string | null;
  readOnly?: boolean;
}

export default function LhdnStampCertificateCard({
  agreementId,
  signedAtIso,
  monthlyRent,
  durationMonths,
  canRemove,
  initialCertificateUrl,
  initialSha256,
  initialReference,
  initialDutyPaidAmount,
  initialStampedAtIso,
  readOnly = false,
}: Props) {
  const { t } = useT();
  const toast = useToast();
  const router = useRouter();

  const [certUrl, setCertUrl] = useState(initialCertificateUrl);
  const [sha256, setSha256] = useState(initialSha256);
  const [reference, setReference] = useState(initialReference ?? '');
  const [dutyPaid, setDutyPaid] = useState(
    initialDutyPaidAmount !== null ? String(initialDutyPaidAmount) : '',
  );
  const [stampedAtIso, setStampedAtIso] = useState(initialStampedAtIso);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const dutyEstimate = calculateMalaysianStampDuty({
    monthlyRent,
    durationMonths,
    extraCopies: 1,
  });
  const deadline = getStampingDeadlineInfo(signedAtIso);
  const estimatedPenalty = calculateLateStampingPenalty(
    dutyEstimate.originalDuty,
    deadline.daysLate,
  );

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      toast.error('Please select a PDF or image certificate file.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (reference.trim()) formData.append('reference', reference.trim());
      if (dutyPaid.trim()) formData.append('dutyPaidAmount', dutyPaid.trim());

      const res = await fetch(
        `/api/agreements/${encodeURIComponent(agreementId)}/stamp-certificate`,
        {
          method: 'POST',
          body: formData,
        },
      );
      const data = await safeParseJson<{
        ok?: boolean;
        certificateUrl?: string;
        fileSha256?: string;
        reference?: string | null;
        dutyPaidAmount?: number | null;
        stampedAt?: string;
        error?: string;
      }>(res);

      if (!res.ok) {
        toast.error(data?.error ?? 'Failed to upload stamp certificate.');
        return;
      }

      setCertUrl(data?.certificateUrl ?? null);
      setSha256(data?.fileSha256 ?? null);
      setReference(data?.reference ?? '');
      setDutyPaid(
        data?.dutyPaidAmount !== null && data?.dutyPaidAmount !== undefined
          ? String(data.dutyPaidAmount)
          : '',
      );
      setStampedAtIso(data?.stampedAt ?? new Date().toISOString());
      setSelectedFile(null);
      toast.success(t('stamp_cert_uploaded_ok'));
      router.refresh();
    } catch {
      toast.error('Network error while uploading stamp certificate.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      const res = await fetch(
        `/api/agreements/${encodeURIComponent(agreementId)}/stamp-certificate`,
        { method: 'DELETE' },
      );
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        toast.error(data?.error ?? 'Failed to remove stamp certificate.');
        return;
      }

      setCertUrl(null);
      setSha256(null);
      setReference('');
      setDutyPaid('');
      setStampedAtIso(null);
      setConfirmOpen(false);
      toast.success(t('stamp_cert_removed_ok'));
      router.refresh();
    } catch {
      toast.error('Network error while removing stamp certificate.');
    } finally {
      setRemoving(false);
    }
  };

  const countdownBadgeClass = deadline.isOverdue
    ? 'border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.1)] text-[#fca5a5]'
    : deadline.daysRemaining <= 7
      ? 'border-[rgba(251,191,36,0.4)] bg-[rgba(251,191,36,0.1)] text-[#fde68a]'
      : 'border-[rgba(74,222,128,0.35)] bg-[rgba(74,222,128,0.08)] text-[#86efac]';

  const countdownText = deadline.isOverdue
    ? t('stamp_cert_deadline_overdue', {
        days: deadline.daysLate,
        date: deadline.deadlineIso,
      })
    : deadline.daysRemaining === 0
      ? t('stamp_cert_deadline_today', { date: deadline.deadlineIso })
      : t('stamp_cert_deadline_ok', {
          days: deadline.daysRemaining,
          date: deadline.deadlineIso,
        });

  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.2)] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold text-[#E8B84B] uppercase tracking-wider">
            {t('stamp_cert_title')}
          </h2>
          <p className="text-xs text-white/50 mt-1">{t('stamp_cert_subtitle')}</p>
        </div>

        {certUrl ? (
          <span className="inline-flex items-center rounded-full border border-[rgba(74,222,128,0.35)] bg-[rgba(74,222,128,0.1)] px-2.5 py-0.5 text-[11px] font-semibold text-[#86efac] shrink-0">
            {t('stamp_cert_status_stamped')}
          </span>
        ) : (
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${countdownBadgeClass}`}
          >
            {countdownText}
          </span>
        )}
      </div>

      {certUrl ? (
        <div className="rounded-lg border border-white/10 bg-[#0f172a]/50 p-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-white/40">Stamped Date</p>
              <p className="text-white mt-0.5">
                {stampedAtIso
                  ? new Date(stampedAtIso).toLocaleDateString('en-MY', {
                      timeZone: 'Asia/Kuala_Lumpur',
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-white/40">Reference No.</p>
              <p className="text-white font-mono mt-0.5">{reference || '—'}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-white/40">Duty Paid</p>
              <p className="text-white mt-0.5">
                {dutyPaid ? `RM ${Number(dutyPaid).toFixed(2)}` : '—'}
              </p>
            </div>
          </div>

          {sha256 && (
            <p className="text-[11px] font-mono text-white/55 break-all">
              SHA-256: {sha256}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href={certUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-3 py-1.5 text-xs font-bold text-[#1C2740] hover:opacity-90"
            >
              {t('stamp_cert_view_btn')}
            </a>
            {sha256 && (
              <Link
                href={`/verify?hash=${encodeURIComponent(sha256)}`}
                className="text-xs font-medium text-[#E8B84B] hover:underline"
              >
                {t('chain_open_public_verify')}
              </Link>
            )}
            {canRemove && !readOnly && (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="text-xs font-medium text-[#f87171] hover:underline ml-auto"
              >
                {t('stamp_cert_remove_btn')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0f172a]/50 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span>
                <span className="text-white/45">{t('stamp_cert_est_duty')}:</span>{' '}
                <strong className="text-white">RM {dutyEstimate.totalDuty.toFixed(2)}</strong>
              </span>
              {estimatedPenalty > 0 && (
                <span className="text-[#fca5a5]">
                  {t('stamp_cert_est_penalty')}:{' '}
                  <strong>RM {estimatedPenalty.toFixed(2)}</strong>
                </span>
              )}
            </div>
            <a
              href="https://mytax.hasil.gov.my"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#E8B84B] hover:underline"
            >
              {t('stamp_cert_open_mytax')}
            </a>
          </div>

          {readOnly ? (
            <p className="rounded-lg border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-4 py-2.5 text-xs text-[#E8B84B]">
              {t('corp_readonly_stamp_note')}
            </p>
          ) : (
            <form
              onSubmit={(e) => { void handleUpload(e); }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            >
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-white/45 mb-1">
                  {t('stamp_cert_file_label')}
                </label>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/80 file:mr-2 file:rounded file:border-0 file:bg-[rgba(196,154,60,0.2)] file:px-2 file:py-1 file:text-xs file:font-semibold file:text-[#E8B84B]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-white/45 mb-1">
                  {t('stamp_cert_ref_label')}
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder={t('stamp_cert_ref_placeholder')}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-white/45 mb-1">
                  {t('stamp_cert_paid_label')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={dutyPaid}
                  onChange={(e) => setDutyPaid(e.target.value)}
                  placeholder={dutyEstimate.totalDuty.toFixed(2)}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2 text-xs font-bold text-[#1C2740] hover:opacity-90 disabled:opacity-50"
                >
                  {uploading ? t('stamp_cert_uploading') : t('stamp_cert_upload_btn')}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmOpen}
        title={t('stamp_cert_remove_title')}
        description={t('stamp_cert_remove_body')}
        confirmLabel={t('stamp_cert_remove_btn')}
        cancelLabel={t('common_cancel')}
        tone="danger"
        busy={removing}
        onConfirm={() => { void handleRemove(); }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
