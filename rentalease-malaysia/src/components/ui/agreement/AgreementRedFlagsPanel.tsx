'use client';

import { useT } from '@/components/providers/LanguageProvider';
import type { AgreementDisplayLanguage, RedFlag } from './types';

function SeverityIcon({ severity }: { severity: string }) {
  if (severity === 'HIGH') {
    return (
      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/20">
        <svg className="h-3 w-3 text-rose-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        </svg>
      </div>
    );
  }
  if (severity === 'MEDIUM') {
    return (
      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20">
        <svg className="h-3 w-3 text-amber-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
    );
  }
  return (
    <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500/20">
      <svg className="h-3 w-3 text-sky-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </div>
  );
}

const CARD_STYLE: Record<string, string> = {
  HIGH: 'border-l-2 border-l-rose-400 border border-rose-400/25 bg-rose-950/35',
  MEDIUM: 'border-l-2 border-l-amber-400 border border-amber-400/25 bg-amber-950/30',
  LOW: 'border-l-2 border-l-sky-400 border border-sky-400/25 bg-sky-950/30',
};

const BADGE_STYLE: Record<string, string> = {
  HIGH: 'border border-rose-400/35 bg-rose-500/15 text-rose-300',
  MEDIUM: 'border border-amber-400/35 bg-amber-500/15 text-amber-300',
  LOW: 'border border-sky-400/35 bg-sky-500/15 text-sky-300',
};

export default function AgreementRedFlagsPanel({
  redFlags,
  displayLanguage,
  showEditTab,
  onOpenEdit,
}: {
  redFlags: RedFlag[];
  displayLanguage: AgreementDisplayLanguage;
  showEditTab: boolean;
  onOpenEdit: () => void;
}) {
  const { t } = useT();
  const isMalay = displayLanguage === 'ms';

  return (
    <div className="p-6 md:p-8">
      <div className="mb-5 border-b border-white/10 pb-4">
        <div className="mb-1 flex items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-500/20">
            <svg className="h-3 w-3 text-rose-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="font-serif text-[22px] font-semibold text-white">
            {t('agree_redflags_title')}
          </h2>
        </div>
        <p className="ml-8 text-[11px] text-white/50">{t('agree_redflags_desc')}</p>
      </div>

      {showEditTab && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4 rounded-xl border border-sky-400/25 bg-sky-950/35 px-4 py-4">
          <div>
            <p className="text-sm font-semibold text-sky-200">{t('agree_redflags_cta_title')}</p>
            <p className="mt-1 text-[11px] text-sky-300/80">{t('agree_redflags_cta_desc')}</p>
          </div>
          <button
            type="button"
            onClick={onOpenEdit}
            className="shrink-0 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-3 py-2 text-[11px] font-semibold text-[#1C2740] transition-opacity hover:opacity-90"
          >
            {t('agree_redflags_cta_btn')}
          </button>
        </div>
      )}

      {redFlags.length === 0 ? (
        <div className="py-14 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-500/15">
            <svg className="h-7 w-7 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <p className="mb-1 font-serif text-[22px] font-semibold text-white">
            {t('agree_redflags_empty_title')}
          </p>
          <p className="text-sm text-white/50">{t('agree_redflags_empty_desc')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {redFlags.map((flag, index) => {
            const sevKey = `agree_severity_${flag.severity}` as
              | 'agree_severity_HIGH'
              | 'agree_severity_MEDIUM'
              | 'agree_severity_LOW';
            return (
              <div
                key={index}
                className={`rounded-xl p-4 ${CARD_STYLE[flag.severity] ?? CARD_STYLE.LOW}`}
              >
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <SeverityIcon severity={flag.severity} />
                    <p className="text-sm font-semibold text-white">{flag.clause}</p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      BADGE_STYLE[flag.severity] ?? BADGE_STYLE.LOW
                    }`}
                  >
                    {sevKey in { agree_severity_HIGH: 1, agree_severity_MEDIUM: 1, agree_severity_LOW: 1 }
                      ? t(sevKey)
                      : flag.severity}
                  </span>
                </div>
                <p className="mb-3 ml-7 text-[13px] leading-relaxed text-white/80">{flag.issue}</p>
                <div className="ml-7 rounded-lg border border-white/10 bg-[#0f172a]/55 px-3.5 py-2.5">
                  <p className="text-[11px] text-white/75">
                    <span className="font-semibold text-[#E8B84B]">
                      {isMalay ? 'Cadangan:' : t('agree_recommendation')}{' '}
                    </span>
                    {flag.recommendation}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
