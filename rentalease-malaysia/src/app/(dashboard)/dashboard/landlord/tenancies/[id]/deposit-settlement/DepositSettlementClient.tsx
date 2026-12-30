'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { localeFor } from '@/lib/i18n';
import {
  canLandlordReviseDeduction,
  canLandlordWithdrawDeduction,
  getLifecycleCompletionState,
  type DeductionEvidencePhoto,
} from '@/lib/depositSettlementWorkflow';

type DeductionStatus = 'PROPOSED' | 'ACCEPTED' | 'DISPUTED' | 'WITHDRAWN';
type RefundStatus = 'PROPOSED' | 'IN_REVIEW' | 'AGREED' | 'DISPUTED' | 'PAID';

interface Deduction {
  id: string;
  reason: string;
  amount: number;
  status: DeductionStatus;
  tenantDisputeNote?: string | null;
  evidencePhotos?: DeductionEvidencePhoto[];
}

interface Refund {
  id: string;
  status: RefundStatus;
  originalAmount: number;
  refundAmount: number;
  paidAt: string | null;
  paidProofUrl: string | null;
  paidProofIsPdf?: boolean;
  deductions: Deduction[];
}

interface MoveOutPhoto {
  id: string;
  area: string;
  imageUrl: string;
}

interface Props {
  tenancyId: string;
  tenantName: string;
  existingRefund: Refund | null;
  moveOutPhotos: MoveOutPhoto[];
}

const STATUS_STYLE: Record<RefundStatus, string> = {
  PROPOSED: 'bg-[rgba(251,191,36,0.08)] text-[#E8B84B]',
  IN_REVIEW: 'bg-[rgba(196,154,60,0.1)] text-[#C49A3C]',
  AGREED: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]',
  DISPUTED: 'bg-[rgba(248,113,113,0.1)] text-[#f87171]',
  PAID: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]',
};

const DEDUCTION_STYLE: Record<DeductionStatus, string> = {
  PROPOSED: 'text-[#E8B84B]',
  ACCEPTED: 'text-[#4ade80]',
  DISPUTED: 'text-[#f87171]',
  WITHDRAWN: 'text-white/30 line-through',
};

type RawDeduction = Omit<Deduction, 'amount'> & { amount: number | string };
type RawRefund = Omit<Refund, 'originalAmount' | 'refundAmount' | 'deductions'> & {
  originalAmount: number | string;
  refundAmount: number | string;
  deductions?: RawDeduction[];
};

function toDeduction(raw: RawDeduction): Deduction {
  return { ...raw, amount: Number(raw.amount) };
}

function toRefund(raw: RawRefund, previous?: Refund | null): Refund {
  return {
    ...raw,
    originalAmount: Number(raw.originalAmount),
    refundAmount: Number(raw.refundAmount),
    paidProofIsPdf: raw.paidProofIsPdf ?? previous?.paidProofIsPdf,
    deductions: (raw.deductions ?? []).map((d) => ({
      ...toDeduction(d),
      evidencePhotos:
        d.evidencePhotos ?? previous?.deductions.find((p) => p.id === d.id)?.evidencePhotos,
    })),
  };
}

interface DraftDeduction {
  reason: string;
  amount: number;
  photoIds: string[];
}

export default function DepositSettlementClient({
  tenancyId,
  tenantName,
  existingRefund: initialRefund,
  moveOutPhotos,
}: Props) {
  const router = useRouter();
  const { lang, t } = useT();
  const locale = localeFor(lang);
  const [refund, setRefund] = useState<Refund | null>(initialRefund);
  const [loading, setLoading] = useState(false);

  const statusLabel: Record<RefundStatus, string> = {
    PROPOSED: t('dep_ten_status_PROPOSED'),
    IN_REVIEW: t('dep_ten_status_IN_REVIEW'),
    AGREED: t('dep_ten_status_AGREED'),
    DISPUTED: t('dep_ten_status_DISPUTED'),
    PAID: t('dep_ten_status_PAID'),
  };

  useEffect(() => {
    setRefund(initialRefund);
  }, [initialRefund]);

  const [draftDeductions, setDraftDeductions] = useState<DraftDeduction[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [newReason, setNewReason] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [addingDeduction, setAddingDeduction] = useState(false);

  const [busyDeductionId, setBusyDeductionId] = useState<string | null>(null);
  const [revisingId, setRevisingId] = useState<string | null>(null);
  const [reviseReason, setReviseReason] = useState('');
  const [reviseAmount, setReviseAmount] = useState('');

  const proofFileRef = useRef<HTMLInputElement>(null);
  const [uploadingProof, setUploadingProof] = useState(false);

  const formatRM = (n: number) =>
    `RM ${n.toLocaleString('en-MY', { minimumFractionDigits: 2 })}`;

  const createRefund = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/deposit-refund/${tenancyId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deductions: draftDeductions }),
      });
      const data = (await res.json().catch(() => null)) as
        | { refund?: RawRefund; error?: string }
        | null;
      if (!res.ok || !data?.refund) {
        throw new Error(data?.error ?? t('dep_err_action'));
      }
      setRefund(toRefund(data.refund));
      setDraftDeductions([]);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dep_err_action'));
    } finally {
      setLoading(false);
    }
  };

  const addDraftDeduction = () => {
    const amount = parseFloat(newAmount);
    if (newReason.trim().length < 5) {
      setError(t('dep_err_reason'));
      return;
    }
    if (!(amount > 0)) {
      setError(t('dep_err_amount'));
      return;
    }
    setError(null);
    setDraftDeductions((prev) => [
      ...prev,
      { reason: newReason.trim(), amount, photoIds: selectedPhotos },
    ]);
    setNewReason('');
    setNewAmount('');
    setSelectedPhotos([]);
  };

  const addDeduction = async () => {
    if (!refund || !newReason.trim() || !newAmount) return;
    setAddingDeduction(true);
    setError(null);
    try {
      const res = await fetch(`/api/deposit-refund/${refund.id}/deductions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: newReason.trim(),
          amount: parseFloat(newAmount),
          photoIds: selectedPhotos,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { deduction?: RawDeduction; error?: string }
        | null;
      if (!res.ok || !data?.deduction) throw new Error(data?.error ?? t('dep_err_action'));
      const createdDeduction = toDeduction(data.deduction);
      setRefund((prev) => {
        if (!prev) return prev;
        const deductions = [...prev.deductions, createdDeduction];
        const newTotal = deductions
          .filter((d) => d.status !== 'WITHDRAWN')
          .reduce((sum, d) => sum + d.amount, 0);
        return {
          ...prev,
          deductions,
          refundAmount: Math.max(0, prev.originalAmount - newTotal),
        };
      });
      router.refresh();
      setNewReason('');
      setNewAmount('');
      setSelectedPhotos([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dep_err_action'));
    } finally {
      setAddingDeduction(false);
    }
  };

  const withdrawDeduction = async (deductionId: string) => {
    if (!refund) return;
    setBusyDeductionId(deductionId);
    setError(null);
    try {
      const res = await fetch(`/api/deposit-refund/${refund.id}/deductions/${deductionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'WITHDRAW' }),
      });
      const data = (await res.json().catch(() => null)) as
        | { refund?: { refundAmount?: number | string; status?: RefundStatus }; error?: string }
        | null;
      if (!res.ok) throw new Error(data?.error ?? t('dep_err_action'));
      setRefund((prev) => {
        if (!prev) return prev;
        const updated = prev.deductions.map((d) =>
          d.id === deductionId ? { ...d, status: 'WITHDRAWN' as DeductionStatus } : d,
        );
        const newTotal = updated
          .filter((d) => d.status !== 'WITHDRAWN')
          .reduce((sum, d) => sum + d.amount, 0);
        return {
          ...prev,
          deductions: updated,
          refundAmount:
            data?.refund?.refundAmount !== undefined
              ? Number(data.refund.refundAmount)
              : Math.max(0, prev.originalAmount - newTotal),
          status: data?.refund?.status ?? prev.status,
        };
      });
      if (revisingId === deductionId) setRevisingId(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dep_err_action'));
    } finally {
      setBusyDeductionId(null);
    }
  };

  const startRevise = (d: Deduction) => {
    setRevisingId(d.id);
    setReviseReason(d.reason);
    setReviseAmount(String(d.amount));
    setError(null);
  };

  const submitRevise = async (deductionId: string) => {
    if (!refund) return;
    const amount = parseFloat(reviseAmount);
    const trimmedReason = reviseReason.trim();
    if (trimmedReason.length < 5) {
      setError(t('dep_err_reason'));
      return;
    }
    if (!(amount > 0)) {
      setError(t('dep_err_amount'));
      return;
    }

    setBusyDeductionId(deductionId);
    setError(null);
    try {
      const res = await fetch(`/api/deposit-refund/${refund.id}/deductions/${deductionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REVISE',
          amount,
          reason: trimmedReason,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            deduction?: RawDeduction;
            refund?: { refundAmount?: number | string; status?: RefundStatus };
            error?: string;
          }
        | null;
      if (!res.ok || !data?.deduction) throw new Error(data?.error ?? t('dep_err_action'));
      const updatedDeduction = toDeduction(data.deduction);
      setRefund((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          deductions: prev.deductions.map((d) =>
            d.id === deductionId
              ? { ...updatedDeduction, evidencePhotos: d.evidencePhotos }
              : d,
          ),
          status: data.refund?.status ?? prev.status,
          refundAmount:
            data.refund?.refundAmount !== undefined
              ? Number(data.refund.refundAmount)
              : prev.refundAmount,
        };
      });
      setRevisingId(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dep_err_action'));
    } finally {
      setBusyDeductionId(null);
    }
  };

  const markPaidRequest = async (file?: File) => {
    if (!refund) return;
    setUploadingProof(true);
    setError(null);
    try {
      const formData = new FormData();
      if (file) formData.append('file', file);
      const res = await fetch(`/api/deposit-refund/${refund.id}/mark-paid`, {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json().catch(() => null)) as
        | { paidProofUrl?: string | null; paidProofIsPdf?: boolean; error?: string }
        | null;
      if (!res.ok) {
        throw new Error(data?.error ?? t('dep_err_action'));
      }
      setRefund((prev) =>
        prev
          ? {
              ...prev,
              status: 'PAID',
              paidAt: new Date().toISOString(),
              paidProofUrl: data?.paidProofUrl ?? prev.paidProofUrl,
              paidProofIsPdf: data?.paidProofIsPdf ?? prev.paidProofIsPdf,
            }
          : prev,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dep_err_action'));
    } finally {
      setUploadingProof(false);
      if (proofFileRef.current) proofFileRef.current.value = '';
    }
  };

  const handleProofUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void markPaidRequest(file);
  };

  const deductionStatusLabel: Record<DeductionStatus, string> = {
    PROPOSED: t('dep_deduct_status_PROPOSED'),
    ACCEPTED: t('dep_deduct_status_ACCEPTED'),
    DISPUTED: t('dep_deduct_status_DISPUTED'),
    WITHDRAWN: t('dep_deduct_status_WITHDRAWN'),
  };

  const renderDeductionFields = (onAdd: () => void, busy: boolean, addLabel: string) => (
    <div className="space-y-3">
      <input
        type="text"
        value={newReason}
        onChange={(e) => setNewReason(e.target.value)}
        placeholder={t('dep_reason_ph')}
        className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0 transition-colors"
      />
      <div className="flex gap-2">
        <input
          type="number"
          value={newAmount}
          onChange={(e) => setNewAmount(e.target.value)}
          placeholder={t('dep_amount_ph')}
          min="0"
          step="0.01"
          className="flex-1 rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0 transition-colors"
        />
        <button
          type="button"
          onClick={onAdd}
          disabled={busy || !newReason.trim() || !newAmount}
          className="bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 disabled:opacity-50 text-[#1C2740] font-semibold px-4 py-2 rounded-lg text-sm"
        >
          {busy ? '…' : addLabel}
        </button>
      </div>

      {moveOutPhotos.length > 0 && (
        <div>
          <p className="text-xs text-white/40 mb-1.5">{t('dep_attach_hint')}</p>
          <div className="flex flex-wrap gap-2">
            {moveOutPhotos.map((photo) => (
              <label key={photo.id} className="cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={selectedPhotos.includes(photo.id)}
                  onChange={(e) =>
                    setSelectedPhotos((prev) =>
                      e.target.checked ? [...prev, photo.id] : prev.filter((id) => id !== photo.id),
                    )
                  }
                />
                <div className={`relative w-14 h-14 rounded-lg overflow-hidden border-2 transition-colors ${selectedPhotos.includes(photo.id) ? 'border-[#C49A3C]' : 'border-[rgba(196,154,60,0.15)]'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.imageUrl} alt={photo.area} className="w-full h-full object-cover" />
                  {selectedPhotos.includes(photo.id) && (
                    <div className="absolute inset-0 bg-[#C49A3C]/20 flex items-center justify-center">
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  )}
                </div>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  if (!refund) {
    const draftTotal = draftDeductions.reduce((sum, d) => sum + d.amount, 0);
    return (
      <div className="space-y-5">
        <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6">
          <p className="font-semibold text-white">{t('dep_start_title')}</p>
          <p className="text-sm text-white/40 mt-1 mb-5">
            {t('dep_start_desc')} ({tenantName})
          </p>

          {draftDeductions.length > 0 && (
            <div className="mb-4 space-y-2">
              {draftDeductions.map((d, i) => (
                <div key={i} className="flex items-start justify-between gap-4 border-b border-white/[0.06] py-2 last:border-0">
                  <div className="min-w-0">
                    <p className="text-sm text-white">{d.reason}</p>
                    {d.photoIds.length > 0 && (
                      <p className="text-xs text-white/40">
                        {t('dep_evidence_count', { count: d.photoIds.length })}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-sm font-semibold text-white">{formatRM(d.amount)}</span>
                    <button
                      type="button"
                      onClick={() => setDraftDeductions((prev) => prev.filter((_, j) => j !== i))}
                      className="text-xs text-[#f87171]/60 hover:text-[#f87171]"
                    >
                      {t('dep_remove')}
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex justify-between pt-1 text-sm">
                <span className="text-white/50">{t('dep_total_deductions')}</span>
                <span className="font-semibold text-white">{formatRM(draftTotal)}</span>
              </div>
            </div>
          )}

          <div className="border-t border-[rgba(196,154,60,0.1)] pt-4">
            <p className="text-xs font-semibold text-white/40 uppercase tracking-wider mb-3">{t('dep_add_deduction')}</p>
            {renderDeductionFields(addDraftDeduction, false, t('dep_add_short'))}
          </div>

          {error && <p className="text-[#f87171] text-sm mt-4">{error}</p>}

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={() => { void createRefund(); }}
              disabled={loading}
              className="bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 disabled:opacity-50 text-[#1C2740] font-semibold px-6 py-2.5 rounded-lg text-sm"
            >
              {loading
                ? t('dep_submitting')
                : draftDeductions.length > 0
                  ? t('dep_submit_deductions', { count: draftDeductions.length })
                  : t('dep_submit_full_refund')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeDeductions = refund.deductions.filter((d) => d.status !== 'WITHDRAWN');
  const canAddDeductions = ['PROPOSED', 'IN_REVIEW'].includes(refund.status);
  const canWithdrawDeductions = ['PROPOSED', 'IN_REVIEW', 'DISPUTED'].includes(refund.status);
  const canMarkPaid = refund.status === 'AGREED';
  const isZeroRefund = refund.refundAmount === 0;
  const lifecycleCompletion = getLifecycleCompletionState(refund.status, lang);

  return (
    <div className="space-y-5">
      {/* Status header */}
      <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-5 flex items-center justify-between">
        <div>
          <p className="text-sm text-white/40">{t('dep_refund_status_label')}</p>
          <span className={`inline-block mt-1 text-sm font-semibold px-3 py-1 rounded-full ${STATUS_STYLE[refund.status]}`}>
            {statusLabel[refund.status]}
          </span>
        </div>
        <div className="text-right">
          <p className="text-xs text-white/40">{t('dep_original_deposit')}</p>
          <p className="font-semibold text-white">{formatRM(refund.originalAmount)}</p>
          <p className="text-xs text-white/40 mt-2">{t('dep_refund_amount')}</p>
          <p className={`font-bold text-lg ${refund.refundAmount === 0 ? 'text-[#f87171]' : 'text-[#4ade80]'}`}>
            {formatRM(refund.refundAmount)}
          </p>
        </div>
      </div>

      {lifecycleCompletion && (
        <div className="rounded-xl border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] px-5 py-4">
          <p className="text-sm font-semibold text-[#4ade80]">
            {lifecycleCompletion.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#4ade80]">
            {lifecycleCompletion.message}
          </p>
        </div>
      )}

      {/* Deductions list */}
      <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-5">
        <h2 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-4">
          {t('dep_deductions_heading')}
        </h2>

        {refund.deductions.length === 0 && (
          <p className="text-sm text-white/40 mb-4">{t('dep_no_deductions')}</p>
        )}

        {refund.deductions.length > 0 && (
          <div className="space-y-3 mb-4">
            {refund.deductions.map((d) => {
              const isBusy = busyDeductionId === d.id;
              const isRevising = revisingId === d.id;

              return (
                <div key={d.id} className="py-2 border-b border-white/[0.06] last:border-0">
                  {isRevising ? (
                    <div className="space-y-2.5 bg-white/[0.03] border border-[rgba(196,154,60,0.2)] rounded-lg p-3">
                      <p className="text-xs font-semibold text-[#C49A3C]">{t('dep_revise_title')}</p>
                      <input
                        type="text"
                        value={reviseReason}
                        onChange={(e) => setReviseReason(e.target.value)}
                        placeholder={t('dep_reason_ph')}
                        className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/25 focus:border-[#C49A3C] focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          value={reviseAmount}
                          onChange={(e) => setReviseAmount(e.target.value)}
                          placeholder={t('dep_amount_ph')}
                          min="0.01"
                          step="0.01"
                          className="w-36 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-[#C49A3C] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => { void submitRevise(d.id); }}
                          disabled={isBusy}
                          className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-3 py-2 text-xs font-semibold text-[#1C2740] disabled:opacity-50"
                        >
                          {isBusy ? t('dep_saving') : t('dep_save_revision')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRevisingId(null)}
                          disabled={isBusy}
                          className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/60 hover:bg-white/5 disabled:opacity-50"
                        >
                          {t('common_cancel')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium ${d.status === 'WITHDRAWN' ? 'text-white/30 line-through' : 'text-white'}`}>
                          {d.reason}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <span className={`text-xs font-medium ${DEDUCTION_STYLE[d.status]}`}>
                            {deductionStatusLabel[d.status]}
                          </span>
                          {d.tenantDisputeNote && (
                            <span className="text-xs text-[#f87171]" title={d.tenantDisputeNote}>
                              — &quot;{d.tenantDisputeNote}&quot;
                            </span>
                          )}
                        </div>
                        {d.evidencePhotos && d.evidencePhotos.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {d.evidencePhotos.map((photo) => (
                              <a
                                key={photo.id}
                                href={photo.imageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={photo.area}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={photo.imageUrl}
                                  alt={t('dep_evidence_alt', { area: photo.area })}
                                  className="h-12 w-12 rounded-md border border-[rgba(196,154,60,0.2)] object-cover"
                                />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        <span className={`text-sm font-semibold ${d.status === 'WITHDRAWN' ? 'text-white/30' : 'text-white'}`}>
                          {formatRM(d.amount)}
                        </span>
                        {canLandlordReviseDeduction(d.status) && canWithdrawDeductions && (
                          <button
                            type="button"
                            onClick={() => startRevise(d)}
                            disabled={isBusy}
                            className="text-xs text-[#C49A3C] hover:text-[#E8B84B] disabled:opacity-50"
                          >
                            {t('dep_revise_btn')}
                          </button>
                        )}
                        {canLandlordWithdrawDeduction(d.status) && canWithdrawDeductions && (
                          <button
                            type="button"
                            onClick={() => { void withdrawDeduction(d.id); }}
                            disabled={isBusy}
                            className="text-xs text-[#f87171]/60 hover:text-[#f87171] disabled:opacity-50"
                          >
                            {isBusy ? '…' : t('dep_withdraw_btn')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {activeDeductions.length > 0 && (
              <div className="flex justify-between pt-2 text-sm">
                <span className="text-white/50">{t('dep_total_deductions')}</span>
                <span className="font-semibold text-white">
                  {formatRM(activeDeductions.reduce((s, d) => s + d.amount, 0))}
                </span>
              </div>
            )}
          </div>
        )}

        {canAddDeductions && (
          <div className="border-t border-[rgba(196,154,60,0.1)] pt-4">
            <p className="text-xs font-semibold text-white/40 uppercase tracking-wider mb-3">{t('dep_add_deduction')}</p>
            {renderDeductionFields(() => { void addDeduction(); }, addingDeduction, t('dep_add_short'))}
          </div>
        )}
      </div>

      {/* Mark as paid */}
      {canMarkPaid && (
        <div className="bg-[rgba(74,222,128,0.08)] border border-[rgba(74,222,128,0.25)] rounded-xl p-5">
          <p className="font-semibold text-[#4ade80] text-sm mb-1">{t('dep_ready_title')}</p>
          {isZeroRefund ? (
            <>
              <p className="text-[#4ade80] text-xs mb-4">
                {t('dep_ready_zero_desc')}
              </p>
              <button
                type="button"
                onClick={() => { void markPaidRequest(); }}
                disabled={uploadingProof}
                className="inline-flex items-center gap-2 text-sm font-semibold px-5 py-2.5 rounded-lg bg-[rgba(74,222,128,0.15)] border border-[rgba(74,222,128,0.3)] text-[#4ade80] hover:opacity-90 disabled:opacity-50"
              >
                {uploadingProof ? t('dep_ready_completing') : t('dep_ready_zero_btn')}
              </button>
            </>
          ) : (
            <>
              <p className="text-[#4ade80] text-xs mb-4">
                {t('dep_ready_pay_desc')} ({formatRM(refund.refundAmount)} · {tenantName})
              </p>
              <input
                ref={proofFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleProofUpload}
                disabled={uploadingProof}
                className="hidden"
                id="proof-upload"
              />
              <label
                htmlFor="proof-upload"
                className={`inline-flex items-center gap-2 text-sm font-semibold px-5 py-2.5 rounded-lg transition-colors ${
                  uploadingProof
                    ? 'bg-white/10 text-white/40 cursor-not-allowed pointer-events-none'
                    : 'bg-[rgba(74,222,128,0.1)] border border-[rgba(74,222,128,0.25)] text-[#4ade80] hover:opacity-90 cursor-pointer'
                }`}
              >
                {uploadingProof ? t('dep_uploading') : t('dep_ready_pay_btn')}
              </label>
            </>
          )}
        </div>
      )}

      {/* Paid state */}
      {refund.status === 'PAID' && (
        <div className="bg-[rgba(74,222,128,0.08)] border border-[rgba(74,222,128,0.25)] rounded-xl p-5 flex items-start gap-3">
          <svg className="w-6 h-6 text-[#4ade80] shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <div className="space-y-2">
            <div>
              <p className="font-semibold text-[#4ade80] text-sm">{t('dep_paid_title')}</p>
              {refund.paidAt && (
                <p className="text-[#4ade80] text-xs mt-0.5">
                  {t('dep_paid_on', {
                    date: new Date(refund.paidAt).toLocaleDateString(locale, {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    }),
                  })}
                </p>
              )}
            </div>
            {refund.paidProofUrl && (
              <div className="flex items-center gap-3">
                <a
                  href={refund.paidProofUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-16 h-16 rounded-lg overflow-hidden border border-[rgba(74,222,128,0.3)] hover:opacity-85 transition-opacity"
                >
                  {refund.paidProofIsPdf ? (
                    <span className="flex h-full w-full items-center justify-center bg-white/[0.04] text-[10px] font-semibold text-[#C49A3C]">
                      PDF
                    </span>
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={refund.paidProofUrl}
                      alt={t('dep_refund_proof_alt')}
                      className="h-full w-full object-cover"
                    />
                  )}
                </a>
                <a href={refund.paidProofUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-[#C49A3C] hover:underline">
                  {t('dep_view_proof')}
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Disputed state */}
      {refund.status === 'DISPUTED' && (
        <div className="bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.25)] rounded-xl p-5">
          <p className="font-semibold text-[#f87171] text-sm">{t('dep_disputed_title')}</p>
          <p className="text-[#f87171] text-xs mt-1 leading-relaxed">
            {t('dep_disputed_desc')}
          </p>
        </div>
      )}

      {error && <p className="text-[#f87171] text-sm">{error}</p>}
    </div>
  );
}
