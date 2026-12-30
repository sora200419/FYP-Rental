'use client';

import { useT } from '@/components/providers/LanguageProvider';
import { WizardStepLayout, FieldGroup, RadioOption, NumberInput, TextInput } from './WizardStepLayout';
import type { WizardFormData } from './WizardTypes';

interface Props {
  data: WizardFormData;
  onChange: (updates: Partial<WizardFormData>) => void;
}

export function Step1HouseRules({ data, onChange }: Props) {
  const { t } = useT();

  return (
    <WizardStepLayout
      step={1}
      title={t('wiz_s1_title')}
      description={t('wiz_s1_desc')}
    >
      <FieldGroup label={t('wiz_s1_pets_label')} help={t('wiz_s1_pets_help')}>
        <div className="space-y-2">
          {[
            { value: 'NONE', label: t('wiz_s1_pets_no') },
            { value: 'CATS_ONLY', label: t('wiz_s1_pets_cats') },
            { value: 'DOGS_ONLY', label: t('wiz_s1_pets_dogs') },
            { value: 'APPROVAL', label: t('wiz_s1_pets_approval') },
            { value: 'UNRESTRICTED', label: t('wiz_s1_pets_any') },
          ].map((opt) => (
            <RadioOption key={opt.value} value={opt.value} current={data.petsPolicy} onChange={(v) => onChange({ petsPolicy: v })} label={opt.label} />
          ))}
        </div>
        {data.petsPolicy !== 'NONE' && (
          <div className="mt-3 ml-7 flex flex-wrap gap-4">
            <NumberInput
              label={t('wiz_s1_pets_max')}
              value={data.petsMaxCount}
              onChange={(v) => onChange({ petsMaxCount: v })}
              min={1}
              max={10}
              placeholder={t('wiz_s1_pets_max_ph')}
            />
            <NumberInput
              label={t('wiz_s1_pets_deposit')}
              value={data.petsDeposit}
              onChange={(v) => onChange({ petsDeposit: v })}
              min={0}
              prefix="RM"
              placeholder={t('wiz_s1_pets_deposit_ph')}
            />
          </div>
        )}
      </FieldGroup>

      <FieldGroup label={t('wiz_s1_smoking_label')}>
        <div className="space-y-2">
          {[
            { value: 'NOT_ANYWHERE', label: t('wiz_s1_smoking_no') },
            { value: 'BALCONY_ONLY', label: t('wiz_s1_smoking_balcony') },
            { value: 'NOT_INDOORS', label: t('wiz_s1_smoking_outdoor') },
            { value: 'ANYWHERE', label: t('wiz_s1_smoking_any') },
          ].map((opt) => (
            <RadioOption key={opt.value} value={opt.value} current={data.smokingPolicy} onChange={(v) => onChange({ smokingPolicy: v })} label={opt.label} />
          ))}
        </div>
      </FieldGroup>

      <FieldGroup label={t('wiz_s1_guests_label')} help={t('wiz_s1_guests_help')}>
        <div className="space-y-2">
          {[
            { value: 'UNRESTRICTED', label: t('wiz_s1_guests_unrestricted') },
            { value: 'LIMITED', label: t('wiz_s1_guests_limited') },
            { value: 'NOTIFICATION', label: t('wiz_s1_guests_notify') },
            { value: 'NOT_ALLOWED', label: t('wiz_s1_guests_none') },
          ].map((opt) => (
            <RadioOption key={opt.value} value={opt.value} current={data.overnightGuests} onChange={(v) => onChange({ overnightGuests: v })} label={opt.label} />
          ))}
        </div>
        {data.overnightGuests === 'LIMITED' && (
          <div className="mt-3 ml-7">
            <NumberInput
              label={t('wiz_s1_guests_max')}
              value={data.overnightMaxNights}
              onChange={(v) => onChange({ overnightMaxNights: v })}
              min={1}
              max={28}
              suffix={t('wiz_s1_guests_suffix')}
              placeholder={t('wiz_s1_guests_ph')}
            />
          </div>
        )}
      </FieldGroup>

      <FieldGroup label={t('wiz_s1_quiet_label')}>
        <div className="space-y-2">
          {[
            { value: 'STANDARD', label: t('wiz_s1_quiet_standard') },
            { value: 'CUSTOM', label: t('wiz_s1_quiet_custom') },
            { value: 'NONE', label: t('wiz_s1_quiet_none') },
          ].map((opt) => (
            <RadioOption key={opt.value} value={opt.value} current={data.quietHoursPolicy} onChange={(v) => onChange({ quietHoursPolicy: v })} label={opt.label} />
          ))}
        </div>
        {data.quietHoursPolicy === 'CUSTOM' && (
          <div className="mt-3 ml-7">
            <TextInput
              label={t('wiz_s1_quiet_custom_label')}
              value={data.quietHoursCustom}
              onChange={(v) => onChange({ quietHoursCustom: v })}
              placeholder={t('wiz_s1_quiet_custom_ph')}
            />
          </div>
        )}
      </FieldGroup>

      <FieldGroup label={t('wiz_s1_extra_label')} help={t('wiz_s1_extra_help')}>
        <TextInput
          value={data.additionalHouseRules}
          onChange={(v) => onChange({ additionalHouseRules: v })}
          placeholder={t('wiz_s1_extra_ph')}
          multiline
        />
      </FieldGroup>
    </WizardStepLayout>
  );
}
