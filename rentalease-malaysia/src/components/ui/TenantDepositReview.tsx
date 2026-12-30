'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { localeFor } from '@/lib/i18n';
import {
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
  paidAt?: string | null;
  paidProofUrl?: string | null;
  paidProofIsPdf?: boolean;
  deductions: Deduction[];
}

interface Props {
  refund: Refund;
  readOnly?: boolean;
}

const STATUS_STYLE: Record<RefundStatus, string> = {
  PROPOSED: 'bg-[rgba(251,191,36,0.08)] text-[#E8B84B]',
  IN_REVIEW: 'bg-[rgba(196,154,60,0.1)] text-[#C49A3C]',
  AGREED: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]',
  DISPUTED: 'bg-[rgba(248,113,113,0.1)] text-[#f87171]',
  PAID: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]',
};

export default function TenantDepositReview({
  refund: initialRefund,
  readOnly = false,
}: Props) {
  const router = useRouter();
  const { lang, t } = useT();
  const [refund, setRefund] = useState<Refund>(initialRefund);

  useEffect(() => {
    setRefund(initialRefund);
  }, [initialRefund]);

  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [responding, setResponding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statusLabel: Record<RefundStatus, string> = {
    PROPOSED: t('dep_ten_status_PROPOSED'),
    IN_REVIEW: t('dep_ten_status_IN_REVIEW'),
    AGREED: t('dep_ten_status_AGREED'),
    DISPUTED: t('dep_ten_status_DISPUTED'),
    PAID: t('dep_ten_status_PAID'),
  };

  const formatRM = (n: number) =>
    `RM ${n.toLocaleString('en-MY', { minimumFractionDigits: 2 })}`;

  const respond = async (deductionId: string, action: 'ACCEPT' | 'DISPUTE') => {
    if (readOnly) return;
    const trimmedNote = disputeNotes[deductionId]?.trim() ?? '';
    if (action === 'DISPUTE' && trimmedNote.length < 5) {
      setError(t('dep_ten_err_min'));
      return;
    }

    setResponding(deductionId);
    setError(null);
    try {
      const res = await fetch(`/api/deposit-refund/${refund.id}/deductions/${deductionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          disputeNote: action === 'DISPUTE' ? trimmedNote : undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { refund?: { status?: RefundStatus; refundAmount?: number | string }; error?: string }
        | null;
      if (!res.ok) throw new Error(data?.error ?? t('dep_err_action'));

      const newStatus = action === 'ACCEPT' ? 'ACCEPTED' : 'DISPUTED';
      setRefund((prev) => ({
        ...prev,
        deductions: prev.deductions.map((d) =>
          d.id === deductionId
            ? {
                ...d,
                status: newStatus as DeductionStatus,
                tenantDisputeNote: action === 'DISPUTE' ? trimmedNote : null,
              }
            : d,
        ),
        status: data?.refund?.status ?? 'IN_REVIEW',
        refundAmount:
          data?.refund?.refundAmount !== undefined
            ? Number(data.refund.refundAmount)
            : prev.refundAmount,
      }));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dep_err_action'));
    } finally {
      setResponding(null);
    }
  };

  const activeDeductions = refund.deductions.filter((d) => d.status !== 'WITHDRAWN');
  const pendingDeductions = activeDeductions.filter((d) => d.status === 'PROPOSED');
  const lifecycleCompletion = getLifecycleCompletionState(refund.status, lang);

  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-white/50 uppercase tracking-wider">
          {t('dep_title')}
        </h2>
        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_STYLE[refund.status]}`}>
          {statusLabel[refund.status]}
        </span>
      </div>

      {readOnly && (
        <div className="rounded-lg border border-[rgba(196,154,60,0.2)] bg-[rgba(196,154,60,0.06)] px-4 py-2.5 text-xs text-[#E8B84B]">
          {t('dep_ten_readonly_note')}
        </div>
      )}

      {lifecycleCompletion && (
        <div className="rounded-lg border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] px-4 py-3">
          <p className="text-sm font-semibold text-[#4ade80]">
            {lifecycleCompletion.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#4ade80]">
            {lifecycleCompletion.message}
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-white/40 text-xs">{t('dep_original_deposit')}</p>
          <p className="font-semibold text-white">{formatRM(refund.originalAmount)}</p>
        </div>
        <div>
          <p className="text-white/40 text-xs">{t('dep_refund_amount')}</p>
          <p className={`font-bold text-lg ${refund.refundAmount === 0 ? 'text-[#f87171]' : 'text-[#4ade80]'}`}>
            {formatRM(refund.refundAmount)}
          </p>
        </div>
      </div>

      {activeDeductions.length > 0 && (
        <div className="space-y-3 border-t border-[rgba(196,154,60,0.1)] pt-4">
          <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">{t('dep_ten_heading')}</p>

          {activeDeductions.map((d) => {
            const noteLength = disputeNotes[d.id]?.trim().length ?? 0;
            const canDispute = noteLength >= 5;

            return (
              <div key={d.id} className="border border-[rgba(196,154,60,0.1)] rounded-lg p-4">
                <div className="flex items-start justify-between mb-2">
                  <p className="text-sm font-medium text-white flex-1">{d.reason}</p>
                  <span className="text-sm font-semibold text-white ml-3">{formatRM(d.amount)}</span>
                </div>

                {d.evidencePhotos && d.evidencePhotos.length > 0 && (
                  <div className="mb-3">
                    <p className="mb-1.5 text-xs font-medium text-white/40">
                      {t('dep_ten_evidence_label')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {d.evidencePhotos.map((photo) => (
                        <a
                          key={photo.id}
                          href={photo.imageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block"
                          title={photo.area}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={photo.imageUrl}
                            alt={t('dep_evidence_alt', { area: photo.area })}
                            className="h-16 w-16 rounded-lg border border-[rgba(196,154,60,0.2)] object-cover"
                          />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {d.status === 'PROPOSED' ? (
                  readOnly ? (
                    <p className="text-xs text-[#E8B84B]">{t('dep_deduct_status_PROPOSED')}</p>
                  ) : (
                    <div className="space-y-2">
                      <textarea
                        value={disputeNotes[d.id] ?? ''}
                        onChange={(e) => setDisputeNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                        placeholder={t('dep_ten_note_ph')}
                        rows={2}
                        className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-xs text-white placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0 transition-colors resize-none"
                      />
                      {!canDispute && (
                        <p className="text-[11px] text-white/35">{t('dep_ten_note_min')}</p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { void respond(d.id, 'ACCEPT'); }}
                          disabled={responding === d.id}
                          className="flex-1 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-semibold px-3 py-1.5 rounded-lg text-xs"
                        >
                          {responding === d.id ? '…' : t('dep_ten_accept_btn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => { void respond(d.id, 'DISPUTE'); }}
                          disabled={responding === d.id || !canDispute}
                          className="flex-1 bg-[rgba(248,113,113,0.08)] hover:bg-[rgba(248,113,113,0.1)] disabled:opacity-50 text-[#f87171] font-semibold px-3 py-1.5 rounded-lg text-xs border border-[rgba(248,113,113,0.25)]"
                        >
                          {responding === d.id ? '…' : t('dep_ten_dispute_btn')}
                        </button>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="mt-1">
                    <span className={`text-xs font-medium ${d.status === 'ACCEPTED' ? 'text-[#4ade80]' : 'text-[#f87171]'}`}>
                      {d.status === 'ACCEPTED' ? t('dep_ten_accepted_msg') : t('dep_ten_disputed_msg')}
                    </span>
                    {d.tenantDisputeNote && (
                      <p className="text-xs text-white/50 mt-0.5">
                        {t('dep_ten_your_note', { note: d.tenantDisputeNote })}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pendingDeductions.length === 0 && refund.status === 'IN_REVIEW' && (
        <div className="bg-[rgba(196,154,60,0.06)] border border-[rgba(196,154,60,0.2)] rounded-lg px-4 py-3 text-xs text-[#C49A3C]">
          {t('dep_ten_banner_in_review')}
        </div>
      )}

      {refund.status === 'DISPUTED' && (
        <div className="bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.25)] rounded-lg px-4 py-3 text-xs text-[#f87171]">
          {t('dep_ten_banner_disputed')}
        </div>
      )}

      {refund.status === 'AGREED' && (
        <div className="bg-[rgba(74,222,128,0.08)] border border-[rgba(74,222,128,0.25)] rounded-lg px-4 py-3 text-xs text-[#4ade80]">
          {t('dep_ten_banner_agreed')}
        </div>
      )}

      {refund.status === 'PAID' && (
        <div className="bg-[rgba(74,222,128,0.08)] border border-[rgba(74,222,128,0.25)] rounded-lg px-4 py-3 space-y-2">
          <div>
            <p className="text-xs text-[#4ade80] font-semibold">{t('dep_ten_status_PAID')}</p>
            {refund.paidAt && (
              <p className="text-xs text-[#4ade80]">
                {new Date(refund.paidAt).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            )}
          </div>
          {refund.paidProofUrl && (
            <div className="flex items-center gap-3">
              <a
                href={refund.paidProofUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-14 h-14 rounded-lg overflow-hidden border border-[rgba(74,222,128,0.3)] hover:opacity-85 transition-opacity"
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
      )}

      {error && <p className="text-[#f87171] text-xs">{error}</p>}
    </div>
  );
}
