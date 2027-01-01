'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { statusLabel } from '@/lib/i18n';
import { safeParseJson } from '@/lib/safeJson';
import { useToast } from './ToastProvider';
import { ProofGrid } from './proof/ProofThumbnail';
import { ApproveRejectControls } from './proof/ApproveRejectControls';

interface Proof {
  id: string;
  imageUrl: string;
  isPdf?: boolean;
  createdAt: Date;
}

interface Props {
  paymentId: string;
  dueDate: string;
  amount: string;
  status: string;
  proofs: Proof[];
}

const STATUS_BADGE: Record<string, string> = {
  PAID: 'bg-[rgba(74,222,128,0.1)] text-[#4ade80]',
  UNDER_REVIEW: 'bg-[rgba(251,191,36,0.08)] text-[#E8B84B]',
  LATE: 'bg-[rgba(248,113,113,0.1)] text-[#f87171]',
};

export default function PaymentVerificationCard({
  paymentId,
  dueDate,
  amount,
  status,
  proofs,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const { lang, t } = useT();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async (action: 'APPROVE' | 'REJECT', reason?: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/payments/${paymentId}/verify`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'APPROVE' ? { action } : { action, rejectionReason: reason }),
      });
      const result = await safeParseJson<{ error?: string }>(response);
      if (!response.ok) {
        const msg = result?.error ?? t('pay_ver_err');
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(action === 'APPROVE' ? t('pay_ver_toast_ok') : t('pay_ver_toast_reject'));
      router.refresh();
    } catch {
      const msg = t('pay_ver_network');
      setError(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="font-semibold text-white text-sm">{dueDate}</p>
          <p className="text-white/40 text-xs mt-0.5">{amount}</p>
        </div>
        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_BADGE[status] ?? 'bg-white/5 text-white/50'}`}>
          {statusLabel('payment', status, lang)}
        </span>
      </div>

      <ProofGrid proofs={proofs} altPrefix={t('pay_up_alt')} pdfLabel={t('pay_ver_open_pdf')} />

      {status === 'UNDER_REVIEW' && (
        <ApproveRejectControls
          isLoading={isLoading}
          approveLabel={t('pay_ver_approve')}
          processingLabel={t('pay_ver_processing')}
          rejectLabel={t('pay_ver_reject')}
          cancelLabel={t('common_cancel')}
          sendRejectLabel={t('pay_ver_send_reject')}
          sendingLabel={t('pay_ver_sending')}
          rejectPlaceholder={t('pay_ver_reject_ph')}
          onApprove={() => void handleVerify('APPROVE')}
          onReject={(reason) => void handleVerify('REJECT', reason)}
        />
      )}

      {error && <p className="text-[#f87171] text-xs mt-2">{error}</p>}
    </div>
  );
}
