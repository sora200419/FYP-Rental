'use client';

import { useT } from '@/components/providers/LanguageProvider';
import { WizardStepLayout, FieldGroup, RadioOption, NumberInput } from './WizardStepLayout';
import type { WizardFormData } from './WizardTypes';

interface Props {
  data: WizardFormData;
  onChange: (updates: Partial<WizardFormData>) => void;
}

function ResponsibleGroup({
  label,
  field,
  data,
  onChange,
}: {
  label: string;
  field: keyof WizardFormData;
  data: WizardFormData;
  onChange: (updates: Partial<WizardFormData>) => void;
}) {
  const { t } = useT();
  const options = [
    { value: 'TENANT', label: t('wiz_s4_resp_tenant') },
    { value: 'LANDLORD', label: t('wiz_s4_resp_landlord') },
    { value: 'SPLIT', label: t('wiz_s4_resp_split') },
    { value: 'DEPENDS', label: t('wiz_s4_resp_cause') },
  ];

  return (
    <div className="border border-[rgba(196,154,60,0.15)] rounded-lg p-4">
      <p className="text-sm font-semibold text-white/70 mb-3">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange({ [field]: opt.value })}
            className={`px-3 py-2 rounded-lg border-2 text-sm font-medium transition-colors ${
              data[field] === opt.value
                ? 'border-[#C49A3C] bg-[rgba(196,154,60,0.06)] text-[#C49A3C]'
                : 'border-white/10 text-white/70 hover:border-white/10'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Step4Maintenance({ data, onChange }: Props) {
  const { t } = useT();

  return (
    <WizardStepLayout
      step={4}
      title={t('wiz_s4_title')}
      description={t('wiz_s4_desc')}
    >
      <FieldGroup label={t('wiz_s4_threshold_label')} help={t('wiz_s4_threshold_help')}>
        <NumberInput
          value={data.minorRepairThreshold}
          onChange={(v) => onChange({ minorRepairThreshold: v ?? 200 })}
          min={0}
          prefix="RM"
          placeholder="200"
        />
      </FieldGroup>

      <FieldGroup label={t('wiz_s4_title')}>
        <div className="space-y-3">
          <ResponsibleGroup
            label={t('wiz_s4_matrix_minor', { amount: data.minorRepairThreshold })}
            field="minorRepairResponsible"
            data={data}
            onChange={onChange}
          />
          <ResponsibleGroup
            label={t('wiz_s4_matrix_plumbing')}
            field="plumbingResponsible"
            data={data}
            onChange={onChange}
          />
          <ResponsibleGroup
            label={t('wiz_s4_matrix_electrical')}
            field="electricalResponsible"
            data={data}
            onChange={onChange}
          />
          <ResponsibleGroup
            label={t('wiz_s4_matrix_appliance')}
            field="applianceResponsible"
            data={data}
            onChange={onChange}
          />
          <ResponsibleGroup
            label={t('wiz_s4_matrix_structural')}
            field="structuralResponsible"
            data={data}
            onChange={onChange}
          />
        </div>
      </FieldGroup>

      <FieldGroup label={t('wiz_s4_urgent_label')} help={t('wiz_s4_urgent_help')}>
        <div className="space-y-2">
          {[
            { value: '24H', label: t('wiz_s4_sla_24') },
            { value: '48H', label: t('wiz_s4_sla_48') },
            { value: '72H', label: t('wiz_s4_sla_72') },
            { value: '7D', label: t('wiz_s4_sla_7d') },
          ].map((opt) => (
            <RadioOption
              key={opt.value}
              value={opt.value}
              current={data.urgentResponseTime}
              onChange={(v) => onChange({ urgentResponseTime: v })}
              label={opt.label}
            />
          ))}
        </div>
      </FieldGroup>
    </WizardStepLayout>
  );
}
