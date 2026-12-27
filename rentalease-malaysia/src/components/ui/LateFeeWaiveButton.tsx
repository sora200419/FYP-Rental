'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { safeParseJson } from '@/lib/safeJson';

interface Props {
  paymentId: string;
  isWaived: boolean;
}

export default function LateFeeWaiveButton({ paymentId, isWaived }: Props) {
  const router = useRouter();
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleToggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/payments/${encodeURIComponent(paymentId)}/late-fee`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: isWaived ? 'restore' : 'waive' }),
      });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? 'Could not update late fee.');
        return;
      }
      router.refresh();
    } catch {
      setError('Network error.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => void handleToggle()}
        disabled={busy}
        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
          isWaived
            ? 'border-white/20 bg-white/5 text-white/70 hover:bg-white/10'
            : 'border-[rgba(196,154,60,0.35)] bg-[rgba(196,154,60,0.08)] text-[#E8B84B] hover:bg-[rgba(196,154,60,0.18)]'
        }`}
      >
        {busy
          ? '…'
          : isWaived
            ? t('late_fee_restore_btn')
            : t('late_fee_waive_btn')}
      </button>
      {error && <span className="text-[11px] text-[#f87171]">{error}</span>}
    </div>
  );
}
