'use client';

import { useT } from '@/components/providers/LanguageProvider';
import { localeFor } from '@/lib/i18n';
import VerifyOnSepoliaButton from '../VerifyOnSepoliaButton';

export default function AgreementSigningAuditCard({
  agreementId,
  contentHash,
  signedAt,
  signedByIp,
  txHash,
}: {
  agreementId: string;
  contentHash: string;
  signedAt?: Date | string | null;
  signedByIp?: string | null;
  txHash?: string | null;
}) {
  const { t, lang } = useT();
  const locale = localeFor(lang);

  return (
    <div className="mt-5 overflow-hidden rounded-2xl border border-[rgba(196,154,60,0.25)] bg-gradient-to-br from-[#0F1629] to-[#141B2E]">
      <div className="border-b border-[rgba(196,154,60,0.14)] px-5 py-4">
        <div className="flex items-center gap-2">
          <svg className="h-4 w-4 text-[#C49A3C]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#C49A3C]">
            {t('agree_audit_title')}
          </p>
        </div>
      </div>
      <div className="space-y-4 px-5 py-5">
        {signedAt && (
          <div className="flex items-start gap-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[rgba(196,154,60,0.12)]">
              <svg className="h-3.5 w-3.5 text-[#C49A3C]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-white/45">{t('agree_audit_signed_at')}</p>
              <p className="mt-0.5 text-xs text-white/80">
                {new Date(signedAt).toLocaleString(locale, { timeZone: 'Asia/Kuala_Lumpur' })}
              </p>
            </div>
          </div>
        )}

        {signedByIp && (
          <div className="flex items-start gap-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[rgba(196,154,60,0.12)]">
              <svg className="h-3.5 w-3.5 text-[#C49A3C]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9" />
              </svg>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-white/45">{t('agree_audit_signed_ip')}</p>
              <p className="mt-0.5 font-mono text-[11px] text-white/80">{signedByIp}</p>
            </div>
          </div>
        )}

        <div className="flex items-start gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[rgba(196,154,60,0.12)]">
            <svg className="h-3.5 w-3.5 text-[#C49A3C]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-white/45">{t('agree_audit_hash')}</p>
            <p className="mt-0.5 break-all font-mono text-[11px] text-white/80">{contentHash}</p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[rgba(196,154,60,0.12)]">
            <svg className="h-3.5 w-3.5 text-[#C49A3C]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-white/45">{t('agree_audit_chain')}</p>
            {txHash ? (
              <a
                href={`https://sepolia.etherscan.io/tx/${encodeURIComponent(txHash)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-0.5 block break-all font-mono text-[11px] text-[#C49A3C] hover:underline"
              >
                {txHash}
              </a>
            ) : (
              <p className="mt-0.5 text-[11px] text-white/45">{t('agree_audit_anchoring')}</p>
            )}
            <VerifyOnSepoliaButton agreementId={agreementId} hasTxHash={Boolean(txHash)} />
          </div>
        </div>
      </div>
    </div>
  );
}
