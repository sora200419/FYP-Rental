import { t, type Language } from '@/lib/i18n';
import { maskMalaysianIc } from '@/lib/evidenceHash';

export function CorporateLeasePartyCard({
  companyName,
  companyRegistrationNo,
  signatoryName,
  signatoryRole,
  signatoryIc,
  signatoryEmail,
  maskIc = false,
  lang,
}: {
  companyName?: string | null;
  companyRegistrationNo?: string | null;
  signatoryName: string;
  signatoryRole?: string | null;
  signatoryIc?: string | null;
  signatoryEmail?: string | null;
  maskIc?: boolean;
  lang: Language;
}) {
  const displayIc = signatoryIc
    ? maskIc
      ? maskMalaysianIc(signatoryIc)
      : signatoryIc
    : null;

  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-5">
      <h2 className="text-xs font-semibold text-white/40 uppercase tracking-wider mb-4">
        {t('corp_party_heading', lang)}
      </h2>
      <div className="space-y-3 text-sm">
        <div>
          <p className="text-white/40 text-xs">{t('corp_party_company', lang)}</p>
          <p className="font-medium text-white mt-0.5">
            {companyName ?? t('corp_party_default_tenant', lang)}
          </p>
          {companyRegistrationNo && (
            <p className="text-xs text-white/50 mt-0.5">
              {t('corp_party_reg_no', lang, { regNo: companyRegistrationNo })}
            </p>
          )}
        </div>
        <div>
          <p className="text-white/40 text-xs">{t('corp_party_signatory', lang)}</p>
          <p className="font-medium text-white mt-0.5">{signatoryName}</p>
          <p className="text-xs text-white/50 mt-0.5">
            {signatoryRole ?? t('corp_party_role_missing', lang)}
            {displayIc ? ` · ${displayIc}` : ''}
          </p>
          {signatoryEmail && (
            <p className="text-xs text-white/40 mt-0.5">{signatoryEmail}</p>
          )}
        </div>
      </div>
    </div>
  );
}
