'use client';

import { useT } from '@/components/providers/LanguageProvider';
import { WizardStepLayout, FieldGroup, RadioOption, NumberInput } from './WizardStepLayout';
import type { WizardFormData } from './WizardTypes';

interface Props {
  data: WizardFormData;
  onChange: (updates: Partial<WizardFormData>) => void;
}

function NoticeMonthsSelector({
  label,
  value,
  onChange,
  allowZero,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  allowZero?: boolean;
}) {
  const { t } = useT();
  const options = allowZero ? [0, 1, 2, 3] : [1, 2, 3];
  const monthLabel = (months: number) =>
    months === 1
      ? t('wiz_s5_notice_month_one', { count: months })
      : t('wiz_s5_notice_month_other', { count: months });

  return (
    <div>
      <p className="text-sm font-medium text-white/70 mb-2">{label}</p>
      <div className="flex gap-3 flex-wrap">
        {options.map((months) => (
          <button
            key={months}
            type="button"
            onClick={() => onChange(months)}
            className={`px-4 py-2 rounded-lg border-2 text-sm font-medium transition-colors ${
              value === months
                ? 'border-[#C49A3C] bg-[rgba(196,154,60,0.06)] text-[#C49A3C]'
                : 'border-white/10 text-white/70 hover:border-white/10'
            }`}
          >
            {months === 0 ? t('wiz_s5_notice_none') : monthLabel(months)}
          </button>
        ))}
        {!options.includes(value) && (
          <button
            type="button"
            className="px-4 py-2 rounded-lg border-2 border-[#C49A3C] bg-[rgba(196,154,60,0.06)] text-[#C49A3C] text-sm font-medium"
          >
            {monthLabel(value)}
          </button>
        )}
      </div>
    </div>
  );
}

export function Step5Ending({ data, onChange }: Props) {
  const { t } = useT();

  return (
    <WizardStepLayout
      step={5}
      title={t('wiz_s5_title')}
      description={t('wiz_s5_desc')}
    >
      <FieldGroup label={t('wiz_s5_title')}>
        <div className="space-y-4">
          <NoticeMonthsSelector
            label={t('wiz_s5_tenant_notice')}
            value={data.tenantNoticeMonths}
            onChange={(v) => onChange({ tenantNoticeMonths: v })}
          />
          <NoticeMonthsSelector
            label={t('wiz_s5_landlord_notice')}
            value={data.landlordNoticeMonths}
            onChange={(v) => onChange({ landlordNoticeMonths: v })}
            allowZero
          />
        </div>
      </FieldGroup>

      <FieldGroup label={t('wiz_s5_early_label')} help={t('wiz_s5_early_help')}>
        <div className="space-y-2">
          <RadioOption value="NONE" current={data.earlyTerminationPenalty} onChange={(v) => onChange({ earlyTerminationPenalty: v })} label={t('wiz_s5_early_none')} />
          <RadioOption value="FORFEIT_DEPOSIT" current={data.earlyTerminationPenalty} onChange={(v) => onChange({ earlyTerminationPenalty: v })} label={t('wiz_s5_early_forfeit')} />
          <RadioOption value="MONTHS_RENT" current={data.earlyTerminationPenalty} onChange={(v) => onChange({ earlyTerminationPenalty: v })} label={t('wiz_s5_early_months')} />
          <RadioOption value="PRORATED" current={data.earlyTerminationPenalty} onChange={(v) => onChange({ earlyTerminationPenalty: v })} label={t('wiz_s5_early_prorated')} />
        </div>
        {data.earlyTerminationPenalty === 'MONTHS_RENT' && (
          <div className="mt-3 ml-7">
            <NumberInput
              label={t('wiz_s5_early_months_label')}
              value={data.earlyTerminationMonths}
              onChange={(v) => onChange({ earlyTerminationMonths: v })}
              min={1}
              max={6}
              suffix={t('wiz_s5_early_months_suffix')}
              placeholder={t('wiz_s5_early_months_ph')}
            />
          </div>
        )}
      </FieldGroup>

      <FieldGroup label={t('wiz_s5_reinstate_label')} help={t('wiz_s5_reinstate_help')}>
        <div className="space-y-2">
          {[
            { value: 'BROOM_CLEAN', label: t('wiz_s5_reinstate_broom') },
            { value: 'PROFESSIONAL_CLEANING', label: t('wiz_s5_reinstate_pro') },
            { value: 'ORIGINAL_STATE', label: t('wiz_s5_reinstate_restore') },
            { value: 'AS_IS', label: t('wiz_s5_reinstate_asis') },
          ].map((opt) => (
            <RadioOption
              key={opt.value}
              value={opt.value}
              current={data.reinstatementLevel}
              onChange={(v) => onChange({ reinstatementLevel: v })}
              label={opt.label}
            />
          ))}
        </div>
      </FieldGroup>

      <FieldGroup label={t('wiz_s5_sublet_label')}>
        <div className="space-y-2">
          <RadioOption value="NOT_ALLOWED" current={data.sublettingPolicy} onChange={(v) => onChange({ sublettingPolicy: v })} label={t('wiz_s5_sublet_no')} />
          <RadioOption value="WITH_CONSENT" current={data.sublettingPolicy} onChange={(v) => onChange({ sublettingPolicy: v })} label={t('wiz_s5_sublet_consent')} />
          <RadioOption value="WITHOUT_CONSENT" current={data.sublettingPolicy} onChange={(v) => onChange({ sublettingPolicy: v })} label={t('wiz_s5_sublet_free')} />
        </div>
      </FieldGroup>
    </WizardStepLayout>
  );
}
