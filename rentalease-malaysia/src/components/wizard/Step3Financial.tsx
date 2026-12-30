'use client';

import { useT } from '@/components/providers/LanguageProvider';
import { WizardStepLayout, FieldGroup, RadioOption, NumberInput, CheckboxGroup } from './WizardStepLayout';
import type { WizardFormData } from './WizardTypes';

interface Props {
  data: WizardFormData;
  onChange: (updates: Partial<WizardFormData>) => void;
}

export function Step3Financial({ data, onChange }: Props) {
  const { t } = useT();

  return (
    <WizardStepLayout
      step={3}
      title={t('wiz_s3_title')}
      description={t('wiz_s3_desc')}
    >
      <FieldGroup label={t('wiz_s3_due_label')} help={t('wiz_s3_due_help')}>
        <div className="flex items-center gap-3">
          <NumberInput
            value={data.rentDueDay}
            onChange={(v) => onChange({ rentDueDay: v ?? 1 })}
            min={1}
            max={28}
            suffix={t('wiz_s3_due_suffix')}
          />
        </div>
      </FieldGroup>

      <FieldGroup label={t('wiz_s3_grace_label')} help={t('wiz_s3_grace_help')}>
        <div className="flex gap-3 flex-wrap">
          {[0, 3, 7, 14].map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => onChange({ gracePeriodDays: days })}
              className={`px-4 py-2 rounded-lg border-2 text-sm font-medium transition-colors ${
                data.gracePeriodDays === days
                  ? 'border-[#C49A3C] bg-[rgba(196,154,60,0.06)] text-[#C49A3C]'
                  : 'border-white/10 text-white/70 hover:border-white/10'
              }`}
            >
              {days === 0 ? t('wiz_s3_grace_none') : t('wiz_s3_grace_days', { days })}
            </button>
          ))}
        </div>
      </FieldGroup>

      <FieldGroup label={t('wiz_s3_penalty_label')} help={t('wiz_s3_penalty_help')}>
        <div className="space-y-2">
          <RadioOption value="NONE" current={data.latePenaltyType} onChange={(v) => onChange({ latePenaltyType: v })} label={t('wiz_s3_pen_none')} />
          <RadioOption value="FLAT" current={data.latePenaltyType} onChange={(v) => onChange({ latePenaltyType: v })} label={t('wiz_s3_pen_flat')} />
          <RadioOption value="PERCENTAGE" current={data.latePenaltyType} onChange={(v) => onChange({ latePenaltyType: v })} label={t('wiz_s3_pen_percent')} />
          <RadioOption value="PER_DAY" current={data.latePenaltyType} onChange={(v) => onChange({ latePenaltyType: v })} label={t('wiz_s3_pen_daily')} />
        </div>
        {data.latePenaltyType !== 'NONE' && (
          <div className="mt-3 ml-7">
            <NumberInput
              label={data.latePenaltyType === 'PERCENTAGE' ? t('wiz_s3_pen_pct_label') : t('wiz_s3_pen_amt_label')}
              value={data.latePenaltyAmount}
              onChange={(v) => onChange({ latePenaltyAmount: v })}
              min={0}
              prefix={data.latePenaltyType !== 'PERCENTAGE' ? 'RM' : undefined}
              suffix={data.latePenaltyType === 'PERCENTAGE' ? '%' : undefined}
              placeholder={t('wiz_s3_pen_ph')}
            />
          </div>
        )}
      </FieldGroup>

      <FieldGroup label={t('wiz_s3_methods_label')}>
        <CheckboxGroup
          options={[
            { value: 'BANK_TRANSFER', label: t('wiz_s3_method_bank') },
            { value: 'CASH', label: t('wiz_s3_method_cash') },
            { value: 'EWALLET', label: t('wiz_s3_method_ewallet') },
          ]}
          selected={data.acceptablePaymentMethods}
          onChange={(v) => onChange({ acceptablePaymentMethods: v })}
        />
      </FieldGroup>

      <FieldGroup label={t('wiz_s3_inc_label')} help={t('wiz_s3_inc_help')}>
        <div className="space-y-2">
          <RadioOption value="NO_INCREASE" current={data.rentIncreaseTerms} onChange={(v) => onChange({ rentIncreaseTerms: v })} label={t('wiz_s3_inc_none')} />
          <RadioOption value="FIXED_PERCENT" current={data.rentIncreaseTerms} onChange={(v) => onChange({ rentIncreaseTerms: v })} label={t('wiz_s3_inc_fixed')} />
          <RadioOption value="MUTUAL_AGREEMENT" current={data.rentIncreaseTerms} onChange={(v) => onChange({ rentIncreaseTerms: v })} label={t('wiz_s3_inc_mutual')} />
        </div>
        {data.rentIncreaseTerms === 'FIXED_PERCENT' && (
          <div className="mt-3 ml-7">
            <NumberInput
              label={t('wiz_s3_inc_pct_label')}
              value={data.rentIncreasePercent}
              onChange={(v) => onChange({ rentIncreasePercent: v })}
              min={0}
              max={20}
              suffix={t('wiz_s3_inc_pct_suffix')}
              placeholder={t('wiz_s3_inc_pct_ph')}
            />
          </div>
        )}
      </FieldGroup>
    </WizardStepLayout>
  );
}
