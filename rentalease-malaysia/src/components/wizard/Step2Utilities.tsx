'use client';

import { useT } from '@/components/providers/LanguageProvider';
import { WizardStepLayout, FieldGroup, RadioOption, TextInput } from './WizardStepLayout';
import type { WizardFormData } from './WizardTypes';

interface Props {
  data: WizardFormData;
  onChange: (updates: Partial<WizardFormData>) => void;
  roomMeta: { wifiIncluded: boolean; waterIncluded: boolean; electricIncluded: boolean };
}

export function Step2Utilities({ data, onChange, roomMeta }: Props) {
  const { t } = useT();
  const allIncluded = roomMeta.wifiIncluded && roomMeta.waterIncluded && roomMeta.electricIncluded;
  const hasExcluded = !roomMeta.wifiIncluded || !roomMeta.waterIncluded || !roomMeta.electricIncluded;

  return (
    <WizardStepLayout
      step={2}
      title={t('wiz_s2_title')}
      description={t('wiz_s2_desc')}
    >
      {/* Utility inclusion summary from room */}
      <div className="bg-[rgba(196,154,60,0.06)] border border-[rgba(196,154,60,0.2)] rounded-lg px-4 py-3 text-sm text-[#C49A3C]">
        <p className="font-semibold mb-1">{t('wiz_s2_included_title')}</p>
        <ul className="list-disc list-inside text-[#C49A3C] space-y-0.5">
          <li>{t('wiz_s2_wifi')}: {roomMeta.wifiIncluded ? t('wiz_s2_included') : t('wiz_s2_not_included')}</li>
          <li>{t('wiz_s2_water')}: {roomMeta.waterIncluded ? t('wiz_s2_included') : t('wiz_s2_not_included')}</li>
          <li>{t('wiz_s2_electric')}: {roomMeta.electricIncluded ? t('wiz_s2_included') : t('wiz_s2_not_included')}</li>
        </ul>
      </div>

      {hasExcluded && (
        <FieldGroup
          label={t('wiz_s2_pay_label')}
          help={t('wiz_s2_pay_help')}
        >
          <div className="space-y-2">
            <RadioOption
              value="DIRECT_TO_PROVIDER"
              current={data.utilityPaymentMethod}
              onChange={(v) => onChange({ utilityPaymentMethod: v })}
              label={t('wiz_s2_pay_direct')}
              description={t('wiz_s2_pay_direct_desc')}
            />
            <RadioOption
              value="REIMBURSE_LANDLORD"
              current={data.utilityPaymentMethod}
              onChange={(v) => onChange({ utilityPaymentMethod: v })}
              label={t('wiz_s2_pay_reimburse')}
              description={t('wiz_s2_pay_reimburse_desc')}
            />
          </div>
        </FieldGroup>
      )}

      {allIncluded && (
        <div className="text-sm text-white/50 italic">{t('wiz_s2_all_included')}</div>
      )}

      <FieldGroup label={t('wiz_s2_dispute_label')} help={t('wiz_s2_dispute_help')}>
        <div className="space-y-2">
          <RadioOption value="OVER_TYPICAL" current={data.utilityDisputeMethod} onChange={(v) => onChange({ utilityDisputeMethod: v })} label={t('wiz_s2_dispute_baseline')} />
          <RadioOption value="SPLIT_50_50" current={data.utilityDisputeMethod} onChange={(v) => onChange({ utilityDisputeMethod: v })} label={t('wiz_s2_dispute_split')} />
          <RadioOption value="LANDLORD_FINAL" current={data.utilityDisputeMethod} onChange={(v) => onChange({ utilityDisputeMethod: v })} label={t('wiz_s2_dispute_landlord')} />
        </div>
      </FieldGroup>

      {roomMeta.wifiIncluded && (
        <FieldGroup label={t('wiz_s2_net_label')} help={t('wiz_s2_net_help')}>
          <div className="flex flex-col gap-3">
            <TextInput
              label={t('wiz_s2_net_provider')}
              value={data.internetProvider}
              onChange={(v) => onChange({ internetProvider: v })}
              placeholder={t('wiz_s2_net_ph')}
            />
            <div>
              <p className="text-sm font-medium text-white/70 mb-1">{t('wiz_s2_net_manager')}</p>
              <div className="flex gap-3 flex-wrap">
                {[
                  { value: 'LANDLORD', label: t('wiz_s2_mgr_landlord') },
                  { value: 'TENANT', label: t('wiz_s2_mgr_tenant') },
                  { value: 'SHARED', label: t('wiz_s2_mgr_shared') },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChange({ internetAccountManager: opt.value })}
                    className={`px-4 py-2 rounded-lg border-2 text-sm font-medium transition-colors ${
                      data.internetAccountManager === opt.value
                        ? 'border-[#C49A3C] bg-[rgba(196,154,60,0.06)] text-[#C49A3C]'
                        : 'border-white/10 text-white/70 hover:border-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </FieldGroup>
      )}

      <FieldGroup label={t('wiz_s2_ac_label')} help={t('wiz_s2_ac_help')}>
        <div className="space-y-2">
          <RadioOption value="LANDLORD_HANDLES_PAYS" current={data.acServicing} onChange={(v) => onChange({ acServicing: v })} label={t('wiz_s2_svc_landlord')} />
          <RadioOption value="LANDLORD_HANDLES_TENANT_PAYS" current={data.acServicing} onChange={(v) => onChange({ acServicing: v })} label={t('wiz_s2_svc_landlord_tenant_pays')} />
          <RadioOption value="TENANT" current={data.acServicing} onChange={(v) => onChange({ acServicing: v })} label={t('wiz_s2_svc_tenant')} />
        </div>
      </FieldGroup>

      <FieldGroup label={t('wiz_s2_pest_label')} help={t('wiz_s2_pest_help')}>
        <div className="space-y-2">
          <RadioOption value="LANDLORD_HANDLES_PAYS" current={data.pestControl} onChange={(v) => onChange({ pestControl: v })} label={t('wiz_s2_svc_landlord')} />
          <RadioOption value="LANDLORD_HANDLES_TENANT_PAYS" current={data.pestControl} onChange={(v) => onChange({ pestControl: v })} label={t('wiz_s2_svc_landlord_tenant_pays')} />
          <RadioOption value="TENANT" current={data.pestControl} onChange={(v) => onChange({ pestControl: v })} label={t('wiz_s2_svc_tenant')} />
        </div>
      </FieldGroup>
    </WizardStepLayout>
  );
}
