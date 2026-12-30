'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getAvailableConditionReportTypes,
  getDefaultConditionReportType,
} from '@/lib/conditionReportWorkflow';
import { useToast } from '@/components/ui/ToastProvider';
import { useT } from '@/components/providers/LanguageProvider';
import { safeParseJson } from '@/lib/safeJson';

interface Props {
  tenancyId: string;
  tenancyStatus: string;
}

export default function CreateConditionReport({
  tenancyId,
  tenancyStatus,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useT();
  const types = getAvailableConditionReportTypes(tenancyStatus);
  const defaultType = getDefaultConditionReportType(tenancyStatus);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedType, setSelectedType] = useState(defaultType ?? 'MOVE_IN');
  const [notes, setNotes] = useState('');
  const [electricityMeterKwh, setElectricityMeterKwh] = useState('');
  const [waterMeterM3, setWaterMeterM3] = useState('');
  const [meterNotes, setMeterNotes] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setNotes('');
    setElectricityMeterKwh('');
    setWaterMeterM3('');
    setMeterNotes('');
    setError(null);
    setSelectedType(defaultType ?? 'MOVE_IN');
  };

  const handleCreate = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/condition-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenancyId,
          type: selectedType,
          notes: notes.trim() || undefined,
          electricityMeterKwh: electricityMeterKwh.trim() || undefined,
          waterMeterM3: waterMeterM3.trim() || undefined,
          meterNotes: meterNotes.trim() || undefined,
        }),
      });

      const result = await safeParseJson<{ error?: string }>(response);

      if (!response.ok) {
        const msg = result?.error ?? t('cond_create_err');
        setError(msg);
        toast.error(msg);
        return;
      }

      toast.success(t('cond_create_ok'));
      setIsOpen(false);
      resetForm();
      router.refresh();
    } catch {
      const msg = t('cond_create_err');
      setError(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const typeLabel = (value: string, fallback: string) => {
    const key = `cond_type_label_${value}`;
    const res = t(key as Parameters<typeof t>[0]);
    return res === key ? fallback : res;
  };
  const typeDesc = (value: string, fallback: string) => {
    const key = `cond_type_desc_${value}`;
    const res = t(key as Parameters<typeof t>[0]);
    return res === key ? fallback : res;
  };

  if (!isOpen) {
    if (types.length === 0) {
      return (
        <div className="text-right shrink-0">
          <button
            disabled
            title={t('cond_create_disabled_hint')}
            className="bg-white/5 text-white/40 text-sm font-semibold px-5 py-2.5 rounded-lg cursor-not-allowed whitespace-nowrap"
          >
            {t('cond_create_btn')}
          </button>
          <p className="text-xs text-white/40 mt-1">
            {t('cond_create_disabled_hint')}
          </p>
        </div>
      );
    }

    return (
      <button
        onClick={() => setIsOpen(true)}
        className="shrink-0 whitespace-nowrap bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 text-[#1C2740] text-sm font-semibold px-5 py-2.5 rounded-lg transition-colors"
      >
        {t('cond_create_btn')}
      </button>
    );
  }

  return (
    <div className="relative shrink-0">
      <div className="absolute right-0 top-0 z-30 w-[min(390px,calc(100vw-2rem))] rounded-xl border border-[rgba(196,154,60,0.18)] bg-[#1C2740] p-6 shadow-2xl shadow-black/30">
        <h3 className="text-sm font-semibold text-white mb-4">
          {t('cond_create_heading')}
        </h3>

        <div className="space-y-2 mb-4">
          {types.map((type) => (
            <label
              key={type.value}
              className={`flex items-start gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all ${
                selectedType === type.value
                  ? 'border-[rgba(196,154,60,0.5)] bg-[rgba(196,154,60,0.06)]'
                  : 'border-[rgba(196,154,60,0.15)] hover:border-white/10'
              }`}
            >
              <input
                type="radio"
                name="reportType"
                value={type.value}
                checked={selectedType === type.value}
                onChange={() => setSelectedType(type.value)}
                className="sr-only"
              />
              <div>
                <p className="text-sm font-medium text-white">{typeLabel(type.value, type.label)}</p>
                <p className="text-xs text-white/50 mt-0.5">
                  {typeDesc(type.value, type.description)}
                </p>
              </div>
            </label>
          ))}
        </div>

        <div className="mb-4">
          <label className="block text-xs font-medium text-white/50 mb-1">
            {t('cond_create_notes_label')}
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder={t('cond_create_notes_ph')}
            maxLength={2000}
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0 transition-colors resize-none"
          />
        </div>

        <div className="mb-4 rounded-lg border border-[rgba(196,154,60,0.15)] bg-[#0f172a]/70 p-3 space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C49A3C]">
            {t('cond_create_meters_heading')}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-white/50 mb-1">
                {t('meter_electric_label')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={electricityMeterKwh}
                onChange={(e) => setElectricityMeterKwh(e.target.value)}
                placeholder="e.g. 1245.5"
                className="w-full rounded-lg border border-white/10 bg-[#1C2740] px-2.5 py-1.5 text-xs text-white placeholder:text-white/25 tabular-nums focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-white/50 mb-1">
                {t('meter_water_label')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={waterMeterM3}
                onChange={(e) => setWaterMeterM3(e.target.value)}
                placeholder="e.g. 340.2"
                className="w-full rounded-lg border border-white/10 bg-[#1C2740] px-2.5 py-1.5 text-xs text-white placeholder:text-white/25 tabular-nums focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-white/50 mb-1">
              {t('meter_notes_label')}
            </label>
            <input
              type="text"
              value={meterNotes}
              onChange={(e) => setMeterNotes(e.target.value)}
              maxLength={500}
              placeholder={t('cond_create_meter_notes_ph')}
              className="w-full rounded-lg border border-white/10 bg-[#1C2740] px-2.5 py-1.5 text-xs text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.5)] focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="bg-[rgba(248,113,113,0.08)] border border-[rgba(248,113,113,0.25)] text-[#f87171] text-sm rounded-lg px-4 py-3 mb-4">
            {error}
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={() => {
              setIsOpen(false);
              resetForm();
            }}
            disabled={isLoading}
            className="flex-1 border border-white/10 text-white/60 hover:bg-white/5 font-semibold py-2.5 rounded-lg transition-colors text-sm"
          >
            {t('common_cancel')}
          </button>
          <button
            onClick={() => { void handleCreate(); }}
            disabled={isLoading}
            className="flex-1 bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 disabled:opacity-50 text-[#1C2740] font-semibold py-2.5 rounded-lg transition-colors text-sm"
          >
            {isLoading ? t('cond_create_loading') : t('cond_create_submit')}
          </button>
        </div>
      </div>
    </div>
  );
}
