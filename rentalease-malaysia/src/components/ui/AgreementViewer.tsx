'use client';

import { useState, type ReactElement } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { statusLabel } from '@/lib/i18n';
import AgreementEditor from './AgreementEditor';
import AgreementFinalizeStep from './AgreementFinalizeStep';
import AgreementDocumentReader from './agreement/AgreementDocumentReader';
import AgreementRedFlagsPanel from './agreement/AgreementRedFlagsPanel';
import AgreementHistoryPanel from './agreement/AgreementHistoryPanel';
import AgreementSigningAuditCard from './agreement/AgreementSigningAuditCard';
import type {
  AgreementChangeRequestSummary,
  AgreementDisplayLanguage,
  AgreementRevisionSummary,
  AgreementTimelineEvent,
  FinalizeChecklistBase,
  RedFlag,
} from './agreement/types';

interface Props {
  agreementId: string;
  status: string;
  rawContent: string;
  plainLanguageSummary: string;
  plainLanguageSummaryMs?: string | null;
  redFlags: RedFlag[];
  redFlagsMs?: RedFlag[] | null;
  tenantName: string;
  propertyAddress: string;
  readOnly?: boolean;
  contentHash?: string | null;
  signedAt?: Date | string | null;
  signedByIp?: string | null;
  txHash?: string | null;
  events?: AgreementTimelineEvent[];
  revisions?: AgreementRevisionSummary[];
  changeRequests?: AgreementChangeRequestSummary[];
  finalizeChecklistBase?: FinalizeChecklistBase | null;
  editable?: boolean;
  editableInitialContent?: string;
  negotiationNotes?: string | null;
  tenancyStartDate?: string;
  tenancyEndDate?: string;
  tenancyMonthlyRent?: number;
  tenancyDepositAmount?: number;
}

type Tab = 'agreement' | 'summary' | 'redflags' | 'edit' | 'history';

const STATUS_STYLE: Record<string, { dot: string; cls: string }> = {
  DRAFT: { dot: 'bg-white/50', cls: 'border-white/15 bg-white/5 text-white/75' },
  FINALIZED: { dot: 'bg-emerald-400', cls: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300' },
  PENDING_SIGNATURE_PROOF: { dot: 'bg-sky-400', cls: 'border-sky-400/35 bg-sky-500/15 text-sky-300' },
  SIGNED: { dot: 'bg-emerald-400', cls: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300' },
  NEGOTIATING: { dot: 'bg-amber-400', cls: 'border-amber-400/35 bg-amber-500/15 text-amber-300' },
};

function StatusPill({ status, label }: { status: string; label: string }) {
  const meta = STATUS_STYLE[status] ?? STATUS_STYLE.DRAFT;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${meta.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {label}
    </span>
  );
}

const TAB_ICONS: Record<Tab, ReactElement> = {
  agreement: (
    <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  summary: (
    <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6h16M4 10h16M4 14h10M4 18h8" />
    </svg>
  ),
  redflags: (
    <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
    </svg>
  ),
  edit: (
    <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
    </svg>
  ),
  history: (
    <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
};

export default function AgreementViewer({
  agreementId,
  status,
  rawContent,
  plainLanguageSummary,
  plainLanguageSummaryMs,
  redFlags,
  redFlagsMs,
  tenantName,
  propertyAddress,
  readOnly = false,
  contentHash,
  signedAt,
  signedByIp,
  txHash,
  events = [],
  revisions = [],
  changeRequests = [],
  finalizeChecklistBase = null,
  editable = false,
  editableInitialContent,
  negotiationNotes,
  tenancyStartDate,
  tenancyEndDate,
  tenancyMonthlyRent,
  tenancyDepositAmount,
}: Props) {
  const { t, tc, lang } = useT();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>('agreement');
  const [displayLanguage, setDisplayLanguage] = useState<AgreementDisplayLanguage>(lang);

  const isMalay = displayLanguage === 'ms';
  const displaySummary =
    isMalay && plainLanguageSummaryMs ? plainLanguageSummaryMs : plainLanguageSummary;
  const displayRedFlags =
    isMalay && redFlagsMs && redFlagsMs.length > 0 ? redFlagsMs : redFlags;

  const highCount = redFlags.filter((f) => f.severity === 'HIGH').length;
  const isDraftLike = status === 'DRAFT' || status === 'NEGOTIATING';
  const isSigned = status === 'SIGNED';
  const hasTenancyTermsForFinalize =
    tenancyStartDate != null &&
    tenancyEndDate != null &&
    tenancyMonthlyRent !== undefined &&
    tenancyDepositAmount !== undefined;
  const showFinalizeButton =
    isDraftLike && !readOnly && finalizeChecklistBase && hasTenancyTermsForFinalize;
  const showEditTab = editable && !readOnly && !isSigned && status !== 'PENDING_SIGNATURE_PROOF';
  const currentVersion = revisions[0]?.versionNumber ?? 1;
  const latestEvents = [...events].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const tabs: { key: Tab; label: string; badge?: number }[] = [
    { key: 'agreement', label: t('agree_tab_agreement') },
    { key: 'summary', label: t('agree_tab_summary') },
    { key: 'redflags', label: t('agree_tab_redflags'), badge: redFlags.length },
    ...(showEditTab ? [{ key: 'edit' as const, label: t('agree_tab_edit') }] : []),
    { key: 'history', label: t('agree_tab_history'), badge: latestEvents.length },
  ];

  return (
    <div>
      {/* Header */}
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <div className="mb-0.5 flex items-center gap-3">
            <div className="h-9 w-[3px] shrink-0 rounded-full bg-gradient-to-b from-[#C49A3C] to-[#E8B84B]" />
            <h1 className="font-serif text-[28px] font-semibold leading-tight tracking-tight text-white">
              {t('agree_title')}
            </h1>
          </div>
          <p className="ml-[15px] mt-0.5 text-sm text-white/55">
            {propertyAddress} &middot; {tenantName}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 pt-1">
          <StatusPill status={status} label={statusLabel('agreement', status, lang)} />
          <div className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/65">
            <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
            </svg>
            v{currentVersion}
          </div>
        </div>
      </div>

      {/* High-severity alert */}
      {highCount > 0 && isDraftLike && !readOnly && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-500/20">
            <svg className="h-4 w-4 animate-pulse text-rose-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-semibold text-rose-200">
              {tc('agree_high_issue', highCount)}
            </p>
            <p className="mt-0.5 text-[11px] text-rose-300/80">{t('agree_high_issue_desc')}</p>
          </div>
        </div>
      )}

      {/* Two-column grid */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_272px]">
        {/* CENTER: document content */}
        <main className="min-w-0">
          <div className="mb-1 flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl border border-[rgba(196,154,60,0.18)] bg-[#1C2740] p-1">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-[12px] font-medium transition-colors ${
                    activeTab === tab.key
                      ? 'border border-[rgba(196,154,60,0.3)] bg-[rgba(196,154,60,0.18)] text-[#E8B84B]'
                      : 'border border-transparent text-white/60 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {TAB_ICONS[tab.key]}
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                        tab.key === 'history' ? 'bg-white/10 text-white/70' : 'bg-rose-500 text-white'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex shrink-0 items-center rounded-xl border border-[rgba(196,154,60,0.18)] bg-[#1C2740] p-1 text-[11px] font-semibold">
              {(['en', 'ms'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setDisplayLanguage(code)}
                  className={`rounded-lg px-3.5 py-1.5 transition-colors ${
                    displayLanguage === code
                      ? 'bg-[rgba(196,154,60,0.18)] text-[#E8B84B]'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {code === 'en' ? 'EN' : 'BM'}
                </button>
              ))}
            </div>
          </div>

          <p className="mb-3 mt-1.5 pl-1 text-[10px] text-white/45">{t('agree_bilingual_hint')}</p>

          <div className="overflow-hidden rounded-2xl border border-[rgba(196,154,60,0.18)] bg-[#161F33] shadow-xl">
            {activeTab === 'agreement' && (
              <div className="p-5 md:p-6">
                <AgreementDocumentReader content={rawContent} />
              </div>
            )}

            {activeTab === 'summary' && (
              <div className="p-6 md:p-8">
                <div className="mb-5 border-b border-white/10 pb-4">
                  <div className="mb-1 flex items-center gap-2">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#C49A3C] to-[#E8B84B]">
                      <svg className="h-3 w-3 text-[#1C2740]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h10M4 18h8" />
                      </svg>
                    </div>
                    <h2 className="font-serif text-[22px] font-semibold text-white">
                      {t('agree_summary_title')}
                    </h2>
                  </div>
                  <p className="ml-8 text-[11px] text-white/50">
                    {isMalay ? t('agree_summary_desc_ms') : t('agree_summary_desc_en')}
                  </p>
                  {isMalay && !plainLanguageSummaryMs && (
                    <span className="ml-8 mt-2 inline-block rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300">
                      {t('agree_summary_ms_unavailable')}
                    </span>
                  )}
                </div>
                <pre className="whitespace-pre-wrap font-sans text-[13.5px] leading-[1.9] text-white/80">
                  {displaySummary}
                </pre>
              </div>
            )}

            {activeTab === 'redflags' && (
              <AgreementRedFlagsPanel
                redFlags={displayRedFlags}
                displayLanguage={displayLanguage}
                showEditTab={showEditTab}
                onOpenEdit={() => setActiveTab('edit')}
              />
            )}

            {showEditTab && (
              <div className={activeTab === 'edit' ? 'p-6 md:p-8' : 'hidden'}>
                <div className="mb-5 border-b border-white/10 pb-4">
                  <h2 className="mb-1 font-serif text-[22px] font-semibold text-white">
                    {t('agree_edit_title')}
                  </h2>
                  <p className="text-sm text-white/55">{t('agree_edit_desc')}</p>
                </div>
                <AgreementEditor
                  agreementId={agreementId}
                  initialContent={editableInitialContent ?? rawContent}
                  negotiationNotes={negotiationNotes}
                  changeRequests={changeRequests}
                />
              </div>
            )}

            {activeTab === 'history' && (
              <AgreementHistoryPanel
                currentVersion={currentVersion}
                events={latestEvents}
                revisions={revisions}
                changeRequests={changeRequests}
                displayLanguage={displayLanguage}
              />
            )}
          </div>
        </main>

        {/* RIGHT: dark action panel */}
        <aside className="self-start">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#131927] to-[#0F1520]">
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#C49A3C]">
                {t('agree_checklist_title')}
              </p>
            </div>

            {showFinalizeButton && (
              <AgreementFinalizeStep
                agreementId={agreementId}
                currentTerms={{
                  startDate: tenancyStartDate!,
                  endDate: tenancyEndDate!,
                  monthlyRent: tenancyMonthlyRent!,
                  depositAmount: tenancyDepositAmount!,
                }}
                finalizeChecklistBase={finalizeChecklistBase!}
                onFinalized={() => router.refresh()}
              />
            )}

            {!showFinalizeButton && (
              <div className="px-4 py-4">
                {redFlags.length > 0 ? (
                  <div className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-3 text-[11px]">
                    <p className="font-semibold text-rose-300">
                      {tc('agree_flags_detected', redFlags.length)}
                    </p>
                    <p className="mt-0.5 text-white/50">{t('agree_flags_detected_desc')}</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-3 text-[11px]">
                    <p className="font-semibold text-emerald-300">{t('agree_flags_none_title')}</p>
                    <p className="mt-0.5 text-white/50">{t('agree_flags_none_desc')}</p>
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-white/10 px-4 pb-4 pt-3">
              <a
                href={`/api/agreements/${agreementId}/pdf`}
                download
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[rgba(196,154,60,0.3)] bg-[rgba(196,154,60,0.08)] px-3 py-2.5 text-[11px] font-semibold text-[#E8B84B] transition-colors hover:bg-[rgba(196,154,60,0.16)]"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                {t('agree_download_pdf')}
              </a>
            </div>
          </div>
        </aside>
      </div>

      {isSigned && contentHash && (
        <AgreementSigningAuditCard
          agreementId={agreementId}
          contentHash={contentHash}
          signedAt={signedAt}
          signedByIp={signedByIp}
          txHash={txHash}
        />
      )}
    </div>
  );
}
