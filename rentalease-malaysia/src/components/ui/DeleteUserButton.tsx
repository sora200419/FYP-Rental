'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';

interface Props {
  userId: string;
  userName: string;
}

export default function DeleteUserButton({ userId, userName }: Props) {
  const router = useRouter();
  const { t } = useT();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    try {
      const qs = reason.trim()
        ? `?reason=${encodeURIComponent(reason.trim())}`
        : '';
      const res = await fetch(`/api/admin/users/${userId}/delete${qs}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('adm_err_generic'));
        return;
      }
      setConfirming(false);
      setReason('');
      router.refresh();
    } catch {
      setError(t('adm_err_network'));
    } finally {
      setLoading(false);
    }
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => {
          setError(null);
          setConfirming(true);
        }}
        aria-label={t('adm_aria_remove', { name: userName })}
        className="rounded-lg border border-[rgba(248,113,113,0.3)] px-3 py-1.5 text-xs font-semibold text-[#f87171] transition-colors hover:bg-[rgba(248,113,113,0.1)]"
      >
        {t('adm_btn_remove')}
      </button>
    );
  }

  return (
    <div className="w-64 rounded-lg border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] p-3 text-left">
      <p className="text-xs font-semibold text-[#f87171]">{t('adm_del_confirm_title', { name: userName })}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-white/60">
        {t('adm_del_confirm_desc')}
      </p>
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        placeholder={t('adm_del_reason_ph')}
        className="mt-2 w-full rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:border-[rgba(248,113,113,0.5)] focus:outline-none"
      />
      {error && <p className="mt-1.5 text-[11px] text-[#f87171]">{error}</p>}
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={() => {
            setConfirming(false);
            setError(null);
          }}
          disabled={loading}
          className="flex-1 rounded-md border border-white/10 px-2.5 py-1 text-xs font-medium text-white/60 hover:bg-white/5 disabled:opacity-40"
        >
          {t('common_cancel')}
        </button>
        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={loading}
          className="flex-1 rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
        >
          {loading ? t('adm_del_removing') : t('adm_btn_confirm')}
        </button>
      </div>
    </div>
  );
}
