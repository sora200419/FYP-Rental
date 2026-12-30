'use client';

import { useState } from 'react';
import { useT } from '@/components/providers/LanguageProvider';
import { localeFor } from '@/lib/i18n';
import type {
  AgreementChangeRequestSummary,
  AgreementDisplayLanguage,
  AgreementRevisionSummary,
  AgreementTimelineEvent,
} from './types';

export default function AgreementHistoryPanel({
  currentVersion,
  events,
  revisions,
  changeRequests,
  displayLanguage,
}: {
  currentVersion: number;
  events: AgreementTimelineEvent[];
  revisions: AgreementRevisionSummary[];
  changeRequests: AgreementChangeRequestSummary[];
  displayLanguage: AgreementDisplayLanguage;
}) {
  const { t, lang } = useT();
  const locale = localeFor(lang);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(
    revisions[0]?.id ?? null,
  );

  const selectedRevision =
    revisions.find((r) => r.id === selectedRevisionId) ?? revisions[0] ?? null;

  return (
    <div className="space-y-6 p-6 md:p-8">
      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3">
        {[
          {
            label: t('agree_stat_version'),
            value: `v${currentVersion}`,
            sub: t('agree_stat_revisions_sub', { count: revisions.length }),
          },
          {
            label: t('agree_stat_events'),
            value: `${events.length}`,
            sub: t('agree_stat_events_sub'),
          },
          {
            label: t('agree_stat_requests'),
            value: `${changeRequests.length}`,
            sub: t('agree_stat_requests_sub'),
          },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-white/10 bg-[#131C30] px-3 py-3.5">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-white/40">
              {s.label}
            </p>
            <p className="font-serif text-2xl font-semibold text-white">{s.value}</p>
            <p className="mt-0.5 text-[11px] text-white/45">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Timeline */}
      <div>
        <h3 className="mb-1 text-sm font-semibold text-white">{t('agree_timeline_title')}</h3>
        <p className="mb-3 text-[11px] text-white/45">{t('agree_timeline_desc')}</p>
        {events.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-white/40">
            {t('agree_timeline_empty')}
          </div>
        ) : (
          <div className="space-y-2">
            {events.map((event) => (
              <div
                key={event.id}
                className="rounded-xl border border-white/10 bg-[#131C30] px-4 py-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold text-white">{event.summary}</p>
                  <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-[#C49A3C]">
                    {event.actorRole === 'LANDLORD'
                      ? t('role_LANDLORD')
                      : event.actorRole === 'TENANT'
                        ? t('role_TENANT')
                        : event.actorRole === 'ADMIN'
                          ? t('role_ADMIN')
                          : event.actorRole}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-white/45">
                  {new Date(event.createdAt).toLocaleString(locale, {
                    timeZone: 'Asia/Kuala_Lumpur',
                  })}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recorded versions */}
      <div className="rounded-xl border border-white/10 bg-[#131C30] p-4">
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">{t('agree_versions_title')}</h3>
            <p className="mt-0.5 text-[11px] text-white/45">{t('agree_versions_desc')}</p>
          </div>
          {revisions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowVersionHistory((c) => !c)}
              className="shrink-0 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-white/80 transition-colors hover:bg-white/10"
            >
              {showVersionHistory ? t('agree_versions_hide') : t('agree_versions_view')}
            </button>
          )}
        </div>

        {revisions.length === 0 && (
          <div className="rounded-lg border border-dashed border-white/15 bg-[#0f172a]/50 px-4 py-5 text-center text-sm text-white/40">
            {t('agree_versions_empty')}
          </div>
        )}

        {revisions.length > 0 && !showVersionHistory && (
          <div className="rounded-lg border border-dashed border-white/15 bg-[#0f172a]/50 px-4 py-4 text-sm text-white/45">
            {t('agree_versions_collapsed', { count: revisions.length })}
          </div>
        )}

        {showVersionHistory && (
          <div className="space-y-2">
            {revisions.map((revision) => (
              <button
                type="button"
                key={revision.id}
                onClick={() => setSelectedRevisionId(revision.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors ${
                  selectedRevision?.id === revision.id
                    ? 'border-[rgba(196,154,60,0.45)] bg-[rgba(196,154,60,0.1)]'
                    : 'border-white/10 bg-[#0f172a]/50 hover:bg-white/5'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-white">
                    {t('agree_version_label', { version: revision.versionNumber })}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/45">
                    {new Date(revision.createdAt).toLocaleString(locale, {
                      timeZone: 'Asia/Kuala_Lumpur',
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {currentVersion === revision.versionNumber && (
                    <span className="rounded-full bg-[rgba(196,154,60,0.2)] px-2 py-0.5 text-[10px] font-bold text-[#E8B84B]">
                      {t('agree_version_current')}
                    </span>
                  )}
                  <span className="text-[11px] font-medium text-white/45">
                    {selectedRevision?.id === revision.id
                      ? t('agree_versions_viewing')
                      : t('agree_versions_view')}
                  </span>
                </div>
              </button>
            ))}

            {selectedRevision && (
              <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-[#0f172a]/70">
                <div className="flex items-start justify-between gap-4 border-b border-white/10 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {t('agree_version_preview', { version: selectedRevision.versionNumber })}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/45">
                      {t('agree_version_snapshot', {
                        date: new Date(selectedRevision.createdAt).toLocaleString(locale, {
                          timeZone: 'Asia/Kuala_Lumpur',
                        }),
                      })}
                    </p>
                  </div>
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/60">
                    {t('agree_version_history_badge')}
                  </span>
                </div>
                <div className="space-y-4 p-4">
                  <div>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.15em] text-white/40">
                      {t('agree_version_text_label')}
                    </p>
                    <div className="max-h-72 overflow-y-auto rounded-lg border border-white/10 bg-[#131C30] px-4 py-4">
                      <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-white/80">
                        {selectedRevision.rawContent}
                      </pre>
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.15em] text-white/40">
                      {t('agree_summary_title')}
                    </p>
                    <div className="max-h-40 overflow-y-auto rounded-lg border border-white/10 bg-[#131C30] px-4 py-4">
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-white/80">
                        {displayLanguage === 'ms' && selectedRevision.plainLanguageSummaryMs
                          ? selectedRevision.plainLanguageSummaryMs
                          : selectedRevision.plainLanguageSummary}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Change requests */}
      <div>
        <h3 className="mb-3 text-sm font-semibold text-white">{t('agree_requests_title')}</h3>
        {changeRequests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-white/40">
            {t('agree_requests_empty')}
          </div>
        ) : (
          <div className="space-y-3">
            {changeRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-xl border border-white/10 bg-[#131C30] px-4 py-4"
              >
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{req.category}</p>
                    <p className="mt-0.5 text-[11px] text-white/45">
                      {new Date(req.createdAt).toLocaleString(locale, {
                        timeZone: 'Asia/Kuala_Lumpur',
                      })}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      req.status === 'RESOLVED'
                        ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-400/30'
                        : 'bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-400/30'
                    }`}
                  >
                    {req.status === 'RESOLVED'
                      ? t('agree_req_status_RESOLVED')
                      : t('agree_req_status_PENDING')}
                  </span>
                </div>
                <p className="mb-2 text-sm text-white/85">{req.requestedChange}</p>
                <p className="text-[11px] text-white/55">
                  <span className="font-semibold text-white/75">{t('agree_request_reason')} </span>
                  {req.reason}
                </p>
                {req.note && (
                  <p className="mt-1.5 text-[11px] text-white/55">
                    <span className="font-semibold text-white/75">{t('agree_request_note')} </span>
                    {req.note}
                  </p>
                )}
                {req.resolvedAt && (
                  <p className="mt-2 text-[11px] text-emerald-400">
                    {t('agree_request_resolved_on', {
                      date: new Date(req.resolvedAt).toLocaleString(locale, {
                        timeZone: 'Asia/Kuala_Lumpur',
                      }),
                    })}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
