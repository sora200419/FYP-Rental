'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from './ToastProvider';
import { useT } from '@/components/providers/LanguageProvider';
import { statusLabel } from '@/lib/i18n';
import { safeParseJson } from '@/lib/safeJson';
import { ProofGrid } from './proof/ProofThumbnail';
import { ApproveRejectControls } from './proof/ApproveRejectControls';

interface Proof {
  id: string;
  imageUrl: string;
  isPdf?: boolean;
  createdAt: Date;
}

interface Props {
  tenancyId: string;
  depositAmount: string;
  depositAmountNumber?: number;
  depositStatus: string;
  proofs: Proof[];
  rejectionReason?: string | null;
}

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-white/5 text-white/50',
  UNDER_REVIEW: 'bg-[rgba(251,191,36,0.08)] text-[#E8B84B]',
  PAID: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]',
  REJECTED: 'bg-[rgba(248,113,113,0.1)] text-[#f87171]',
};

export default function DepositVerificationCard({
  tenancyId,
  depositAmount,
  depositAmountNumber,
  depositStatus,
  proofs,
  rejectionReason,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const { lang, t } = useT();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (depositAmountNumber !== undefined && depositAmountNumber <= 0) {
    return (
      <div className="mt-4 border-t border-[rgba(196,154,60,0.1)] pt-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold text-white/70">
            {t('dep_ver_heading', { amount: depositAmount })}
          </p>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/5 text-white/50">
            {t('dep_ver_not_required')}
          </span>
        </div>
        <p className="text-xs text-white/40">{t('dep_ver_not_required_desc')}</p>
      </div>
    );
  }

  const handleVerify = async (action: 'APPROVE' | 'REJECT', reason?: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenancies/${tenancyId}/deposit-proof/verify`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'APPROVE' ? { action } : { action, rejectionReason: reason }),
      });
      const result = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        const msg = result?.error ?? t('dep_ver_err');
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(action === 'APPROVE' ? t('dep_up_confirmed') : t('dep_up_rejected'));
      router.refresh();
    } catch {
      const msg = t('dep_ver_err');
      setError(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mt-4 border-t border-[rgba(196,154,60,0.1)] pt-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold text-white/70">
          {t('dep_ver_heading', { amount: depositAmount })}
        </p>
        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_BADGE[depositStatus] ?? 'bg-white/5 text-white/50'}`}>
          {statusLabel('payment', depositStatus, lang)}
        </span>
      </div>

      {depositStatus === 'REJECTED' && rejectionReason && (
        <div className="bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.25)] rounded-lg px-3 py-2 mb-3">
          <p className="text-xs text-[#f87171]">
            <span className="font-semibold">{t('dep_ver_rejected_prefix')}</span> {rejectionReason}
          </p>
        </div>
      )}

      <ProofGrid proofs={proofs} altPrefix={t('dep_up_proof_alt')} pdfLabel={t('dep_ver_open_pdf')} />

      {depositStatus === 'PENDING' && (
        <p className="text-xs text-white/40 italic">{t('dep_ver_empty')}</p>
      )}

      {depositStatus === 'UNDER_REVIEW' && (
        <ApproveRejectControls
          isLoading={isLoading}
          approveLabel={t('dep_ver_confirm_btn')}
          processingLabel={t('dep_ver_processing')}
          rejectLabel={t('dep_ver_reject_btn')}
          cancelLabel={t('common_cancel')}
          sendRejectLabel={t('dep_ver_send_reject')}
          sendingLabel={t('dep_ver_sending')}
          rejectPlaceholder={t('dep_ver_reject_ph')}
          onApprove={() => void handleVerify('APPROVE')}
          onReject={(reason) => void handleVerify('REJECT', reason)}
        />
      )}

      {error && <p className="text-[#f87171] text-xs mt-2">{error}</p>}
    </div>
  );
}
