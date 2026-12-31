'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';

interface Props {
  tenancyId: string;
}

export default function TerminateForm({ tenancyId }: Props) {
  const router = useRouter();
  const { t } = useT();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed) { setError(t('ten_term_err_confirm')); return; }
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch(`/api/tenancies/${tenancyId}/terminate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? t('ten_term_err_generic'));
      }

      router.push(`/dashboard/landlord/tenancies/${tenancyId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('ten_renew_err_unexpected'));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-white/70 mb-1">
          {t('ten_term_reason_label')}
        </label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={4}
          placeholder={t('ten_term_reason_ph')}
          className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0 transition-colors resize-none"
          required
          minLength={10}
        />
      </div>

      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-white/10 text-[#f87171] focus:ring-[#f87171]"
        />
        <span className="text-sm text-white/70">
          {t('ten_term_confirm_text')}
        </span>
      </label>

      {error && <p className="text-[#f87171] text-sm">{error}</p>}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={submitting || !confirmed}
          className="bg-[rgba(248,113,113,0.1)] border border-[rgba(248,113,113,0.25)] hover:opacity-90 disabled:opacity-50 text-[#f87171] font-semibold px-6 py-2.5 rounded-lg text-sm transition-colors"
        >
          {submitting ? t('ten_term_submitting') : t('ten_term_submit')}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="border border-white/10 text-white/70 font-semibold px-5 py-2.5 rounded-lg text-sm hover:bg-white/5 transition-colors"
        >
          {t('common_cancel')}
        </button>
      </div>
    </form>
  );
}
