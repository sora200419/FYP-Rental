'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';

interface Props {
  tenancyId: string;
  currentEndDate: string;
  currentMonthlyRent: number;
  currentDepositAmount: number;
}

export default function RenewForm({ tenancyId, currentEndDate, currentMonthlyRent, currentDepositAmount }: Props) {
  const router = useRouter();
  const { t } = useT();

  // Default: new term starts day after current end (or today in MYT if already expired),
  // and runs exactly 12 calendar months (start + 1 year - 1 day) so 12 monthly payments are generated.
  const toUtcDateInput = (d: Date) => d.toISOString().slice(0, 10);
  const [ey, em, ed] = currentEndDate.slice(0, 10).split('-').map(Number);
  const nextDayAfterCurrentEnd = toUtcDateInput(new Date(Date.UTC(ey, em - 1, ed + 1)));

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
  }).format(new Date());
  const minimumRenewalStart =
    nextDayAfterCurrentEnd > today ? nextDayAfterCurrentEnd : today;

  const [sy, sm, sd] = minimumRenewalStart.split('-').map(Number);
  const defaultEnd = toUtcDateInput(new Date(Date.UTC(sy + 1, sm - 1, sd - 1)));

  const [startDate, setStartDate] = useState(minimumRenewalStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [monthlyRent, setMonthlyRent] = useState(String(currentMonthlyRent));
  const [depositAmount, setDepositAmount] = useState(String(currentDepositAmount));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    if (startDate < minimumRenewalStart) {
      setError(
        minimumRenewalStart === today
          ? t('ten_renew_err_past')
          : t('ten_renew_err_after_end'),
      );
      setSubmitting(false);
      return;
    }
    if (endDate <= startDate) {
      setError(t('ten_renew_err_end_order'));
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`/api/tenancies/${tenancyId}/renew`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate: new Date(startDate).toISOString(),
          endDate: new Date(endDate).toISOString(),
          monthlyRent: parseFloat(monthlyRent),
          depositAmount: parseFloat(depositAmount),
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? t('ten_renew_err_generic'));
      }

      const data = await res.json();
      router.push(`/dashboard/landlord/tenancies/${data.tenancyId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('ten_renew_err_unexpected'));
      setSubmitting(false);
    }
  };

  const inputClass = 'w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0 transition-colors';
  const labelClass = 'block text-sm font-medium text-white/70 mb-1';

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>{t('ten_renew_start_label')}</label>
          <input
            type="date"
            value={startDate}
            min={minimumRenewalStart}
            onChange={(e) => setStartDate(e.target.value)}
            className={inputClass}
            required
          />
        </div>
        <div>
          <label className={labelClass}>{t('ten_renew_end_label')}</label>
          <input
            type="date"
            value={endDate}
            min={minimumRenewalStart}
            onChange={(e) => setEndDate(e.target.value)}
            className={inputClass}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>{t('ten_renew_rent_label')}</label>
          <input
            type="number"
            value={monthlyRent}
            onChange={(e) => setMonthlyRent(e.target.value)}
            min="0"
            step="0.01"
            className={inputClass}
            required
          />
        </div>
        <div>
          <label className={labelClass}>{t('ten_renew_deposit_label')}</label>
          <input
            type="number"
            value={depositAmount}
            onChange={(e) => setDepositAmount(e.target.value)}
            min="0"
            step="0.01"
            className={inputClass}
            required
          />
        </div>
      </div>

      <div className="bg-[rgba(196,154,60,0.06)] border border-[rgba(196,154,60,0.2)] rounded-lg px-4 py-3 text-xs text-[#C49A3C]">
        {t('ten_renew_notice')}
      </div>

      {error && <p className="text-[#f87171] text-sm">{error}</p>}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 disabled:opacity-50 text-[#1C2740] font-semibold px-6 py-2.5 rounded-lg text-sm transition-colors"
        >
          {submitting ? t('ten_renew_submitting') : t('ten_renew_submit')}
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
