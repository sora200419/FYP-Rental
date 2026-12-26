'use client';

import { useMemo, useState } from 'react';
import {
  calculateMalaysianStampDuty,
  type StampDutyBand,
} from '@/lib/stampDuty';
import { t, type Language } from '@/lib/i18n';
import { useLanguage } from '@/components/providers/LanguageProvider';

interface Props {
  defaultMonthlyRent?: number;
  defaultDurationMonths?: number;
  defaultExtraCopies?: number;
  compact?: boolean;
  lang?: Language;
}

const BAND_KEY: Record<StampDutyBand, 'stamp_band_1y' | 'stamp_band_3y' | 'stamp_band_5y' | 'stamp_band_over5y'> = {
  UP_TO_1_YEAR: 'stamp_band_1y',
  '1_TO_3_YEARS': 'stamp_band_3y',
  '3_TO_5_YEARS': 'stamp_band_5y',
  OVER_5_YEARS: 'stamp_band_over5y',
};

function formatRM(value: number): string {
  return `RM ${value.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function StampDutyCalculator({
  defaultMonthlyRent = 1500,
  defaultDurationMonths = 12,
  defaultExtraCopies = 1,
  compact = false,
  lang: explicitLang,
}: Props) {
  const contextLang = useLanguage();
  const lang = explicitLang ?? contextLang;

  const [rentInput, setRentInput] = useState(String(defaultMonthlyRent));
  const [durationInput, setDurationInput] = useState(String(defaultDurationMonths));
  const [copiesInput, setCopiesInput] = useState(String(defaultExtraCopies));

  const result = useMemo(
    () =>
      calculateMalaysianStampDuty({
        monthlyRent: Number(rentInput) || 0,
        durationMonths: Number(durationInput) || 1,
        extraCopies: Math.max(0, Math.min(10, Number(copiesInput) || 0)),
      }),
    [rentInput, durationInput, copiesInput],
  );

  return (
    <div
      className={`rounded-2xl border border-[rgba(196,154,60,0.2)] bg-[#1C2740] ${
        compact ? 'p-5' : 'p-6 sm:p-7'
      }`}
    >
      <div className="mb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#C49A3C]">
          LHDN · Stamp Act 1949
        </p>
        <h3 className={`font-serif font-bold text-white mt-1 ${compact ? 'text-xl' : 'text-2xl'}`}>
          {t('stamp_title', lang)}
        </h3>
        <p className="text-xs text-white/50 mt-1">{t('stamp_subtitle', lang)}</p>
      </div>

      <div className={`grid gap-4 ${compact ? 'sm:grid-cols-3' : 'md:grid-cols-3'}`}>
        <div>
          <label htmlFor="sd-rent" className="block text-xs font-medium text-white/60 mb-1.5">
            {t('stamp_monthly_rent', lang)}
          </label>
          <input
            id="sd-rent"
            type="number"
            min={0}
            step="50"
            value={rentInput}
            onChange={(e) => setRentInput(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3.5 py-2.5 text-sm text-white tabular-nums focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sd-duration" className="block text-xs font-medium text-white/60 mb-1.5">
            {t('stamp_duration_months', lang)}
          </label>
          <input
            id="sd-duration"
            type="number"
            min={1}
            max={120}
            step={1}
            value={durationInput}
            onChange={(e) => setDurationInput(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3.5 py-2.5 text-sm text-white tabular-nums focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sd-copies" className="block text-xs font-medium text-white/60 mb-1.5">
            {t('stamp_extra_copies', lang)}
          </label>
          <input
            id="sd-copies"
            type="number"
            min={0}
            max={10}
            step={1}
            value={copiesInput}
            onChange={(e) => setCopiesInput(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3.5 py-2.5 text-sm text-white tabular-nums focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-[rgba(196,154,60,0.16)] bg-[#0f172a] p-4 space-y-2.5 text-sm">
        <div className="flex items-center justify-between gap-4">
          <span className="text-white/55">{t('stamp_annual_rent', lang)}</span>
          <span className="text-white font-medium tabular-nums">{formatRM(result.annualRent)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-white/55">{t('stamp_band_label', lang)}</span>
          <span className="text-[#E8B84B] font-medium text-right">
            {t(BAND_KEY[result.band], lang)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-white/55">{t('stamp_original_duty', lang)}</span>
          <span className="text-white font-medium tabular-nums">
            {formatRM(result.originalDuty)}
          </span>
        </div>
        {result.extraCopies > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-white/55">
              {t('stamp_copy_duty', lang, { count: result.extraCopies })}
            </span>
            <span className="text-white font-medium tabular-nums">
              {formatRM(result.copyDuty)}
            </span>
          </div>
        )}
        <div className="border-t border-white/10 pt-2.5 flex items-center justify-between gap-4">
          <span className="font-semibold text-white">{t('stamp_total_duty', lang)}</span>
          <span className="text-xl font-bold text-[#E8B84B] tabular-nums">
            {formatRM(result.totalDuty)}
          </span>
        </div>
      </div>

      {result.minimumApplied && (
        <p className="mt-3 text-xs text-[#E8B84B]">{t('stamp_min_applied', lang)}</p>
      )}

      <div className="mt-4 space-y-1.5 text-xs text-white/50 leading-relaxed">
        <p>{t('stamp_deadline_note', lang)}</p>
        <p>{t('stamp_penalty_note', lang)}</p>
        <p className="text-white/40">{t('stamp_disclaimer', lang)}</p>
      </div>
    </div>
  );
}
