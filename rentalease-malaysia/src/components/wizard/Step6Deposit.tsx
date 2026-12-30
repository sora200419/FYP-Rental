'use client';

import { useT } from '@/components/providers/LanguageProvider';
import { WizardStepLayout, FieldGroup, RadioOption, CheckboxGroup } from './WizardStepLayout';
import type { WizardFormData } from './WizardTypes';

interface Props {
  data: WizardFormData;
  onChange: (updates: Partial<WizardFormData>) => void;
}

export function Step6Deposit({ data, onChange }: Props) {
  const { t } = useT();

  return (
    <WizardStepLayout
      step={6}
      title={t('wiz_s6_title')}
      description={t('wiz_s6_desc')}
    >
      <FieldGroup
        label={t('wiz_s6_refund_label')}
        help={t('wiz_s6_refund_help')}
      >
        <div className="flex gap-3 flex-wrap">
          {[7, 14, 30, 60].map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => onChange({ depositRefundDays: days })}
              className={`px-4 py-2 rounded-lg border-2 text-sm font-medium transition-colors ${
                data.depositRefundDays === days
                  ? 'border-[#C49A3C] bg-[rgba(196,154,60,0.06)] text-[#C49A3C]'
                  : 'border-white/10 text-white/70 hover:border-white/10'
              }`}
            >
              {t('wiz_s6_refund_days', { days })}
            </button>
          ))}
        </div>
      </FieldGroup>

      <FieldGroup
        label={t('wiz_s6_deduct_label')}
        help={t('wiz_s6_deduct_help')}
      >
        <CheckboxGroup
          options={[
            { value: 'DAMAGE', label: t('wiz_s6_ded_damage') },
            { value: 'UNPAID_RENT', label: t('wiz_s6_ded_rent') },
            { value: 'UNPAID_UTILITIES', label: t('wiz_s6_ded_utility') },
            { value: 'CLEANING', label: t('wiz_s6_ded_cleaning') },
          ]}
          selected={data.deductionCategories}
          onChange={(v) => onChange({ deductionCategories: v })}
        />
      </FieldGroup>

      <FieldGroup
        label={t('wiz_s6_dispute_label')}
        help={t('wiz_s6_dispute_help')}
      >
        <div className="space-y-2">
          <RadioOption
            value="PLATFORM_MESSAGING"
            current={data.disputeResolution}
            onChange={(v) => onChange({ disputeResolution: v })}
            label={t('wiz_s6_disp_discussion')}
          />
          <RadioOption
            value="MEDIATION"
            current={data.disputeResolution}
            onChange={(v) => onChange({ disputeResolution: v })}
            label={t('wiz_s6_disp_mediation')}
          />
          <RadioOption
            value="COURT"
            current={data.disputeResolution}
            onChange={(v) => onChange({ disputeResolution: v })}
            label={t('wiz_s6_disp_tribunal')}
          />
        </div>
      </FieldGroup>

      <FieldGroup
        label={t('wiz_s6_util_dep_label')}
        help={t('wiz_s6_util_dep_help')}
      >
        <div className="space-y-2">
          <RadioOption value="NONE" current={data.utilityDepositHandling} onChange={(v) => onChange({ utilityDepositHandling: v })} label={t('wiz_s6_util_none')} />
          <RadioOption value="COMBINED" current={data.utilityDepositHandling} onChange={(v) => onChange({ utilityDepositHandling: v })} label={t('wiz_s6_util_combined')} />
          <RadioOption value="SEPARATE" current={data.utilityDepositHandling} onChange={(v) => onChange({ utilityDepositHandling: v })} label={t('wiz_s6_util_separate')} />
        </div>
      </FieldGroup>
    </WizardStepLayout>
  );
}
