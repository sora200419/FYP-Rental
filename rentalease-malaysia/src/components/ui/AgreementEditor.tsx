'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';
import { localeFor } from '@/lib/i18n';
import AgreementSuggestionDiff from './AgreementSuggestionDiff';
import { ConfirmModal } from './ConfirmModal';
import { useToast } from './ToastProvider';
import { safeParseJson } from '@/lib/safeJson';

interface Props {
  agreementId: string;
  initialContent: string;
  negotiationNotes?: string | null;
  changeRequests?: Array<{
    id: string;
    category: string;
    requestedChange: string;
    reason: string;
    note?: string | null;
    status: string;
  }>;
}

type AiState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'suggestion'; content: string }
  | { status: 'error'; message: string };

export default function AgreementEditor({
  agreementId,
  initialContent,
  negotiationNotes,
  changeRequests = [],
}: Props) {
  const { t, lang } = useT();
  const locale = localeFor(lang);
  const router = useRouter();
  const toast = useToast();

  const [content, setContent] = useState(initialContent);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshingAnalysis, setIsRefreshingAnalysis] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisSuccess, setAnalysisSuccess] = useState(false);
  const [resolvedRequestIds, setResolvedRequestIds] = useState<string[]>([]);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const [instruction, setInstruction] = useState('');
  const [aiState, setAiState] = useState<AiState>({ status: 'idle' });

  const isDirty = content !== initialContent;
  const canSave = isDirty || resolvedRequestIds.length > 0;

  useEffect(() => {
    setContent((prev) => (prev === initialContent ? prev : !isDirty ? initialContent : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialContent]);

  const pendingRequestCount = changeRequests.filter(
    (request) =>
      request.status === 'PENDING' && !resolvedRequestIds.includes(request.id),
  ).length;

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);
    setAnalysisError(null);
    setAnalysisSuccess(false);

    try {
      const res = await fetch(`/api/agreements/${agreementId}/content`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawContent: content,
          resolvedChangeRequestIds: resolvedRequestIds,
        }),
      });

      const data = await safeParseJson<{ error?: string }>(res);

      if (!res.ok) {
        const msg = data?.error || t('agree_editor_err_save');
        setSaveError(msg);
        toast.error(msg);
        return;
      }

      setSaveSuccess(true);
      toast.success(t('agree_editor_save_toast'));
      setResolvedRequestIds([]);
      router.refresh();
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch {
      const msg = t('agree_editor_err_network');
      setSaveError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRefreshAnalysis = async () => {
    if (isDirty) {
      const msg = t('agree_editor_save_before_refresh');
      setAnalysisError(msg);
      setAnalysisSuccess(false);
      toast.info(msg);
      return;
    }

    setIsRefreshingAnalysis(true);
    setAnalysisError(null);
    setAnalysisSuccess(false);

    try {
      const res = await fetch(`/api/agreements/${agreementId}/analysis`, {
        method: 'POST',
      });

      const data = await safeParseJson<{ error?: string }>(res);

      if (!res.ok || !data) {
        const msg = data?.error || t('agree_editor_err_timeout');
        setAnalysisError(msg);
        toast.error(msg);
        return;
      }

      setAnalysisSuccess(true);
      toast.success(t('agree_editor_analysis_toast'));
      router.refresh();
      setTimeout(() => setAnalysisSuccess(false), 3000);
    } catch {
      const msg = t('agree_editor_err_network');
      setAnalysisError(msg);
      toast.error(msg);
    } finally {
      setIsRefreshingAnalysis(false);
    }
  };

  const handleAiAssist = async () => {
    if (instruction.trim().length < 10 || aiState.status === 'loading') return;
    setAiState({ status: 'loading' });

    try {
      const res = await fetch(`/api/agreements/${agreementId}/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentContent: content,
          instruction: instruction.trim(),
        }),
      });

      const data = await safeParseJson<{
        error?: string;
        suggestedContent?: string;
      }>(res);

      if (!res.ok || !data?.suggestedContent) {
        setAiState({
          status: 'error',
          message: data?.error || t('agree_editor_err_timeout'),
        });
        return;
      }

      setAiState({ status: 'suggestion', content: data.suggestedContent });
    } catch {
      setAiState({
        status: 'error',
        message: t('agree_editor_err_network'),
      });
    }
  };

  const handleApplySuggestion = () => {
    if (aiState.status !== 'suggestion') return;
    setContent(aiState.content);
    setAiState({ status: 'idle' });
    setInstruction('');
    toast.info(t('agree_editor_ai_applied_toast'));
  };

  const handleDiscardSuggestion = () => {
    setAiState({ status: 'idle' });
  };

  const handleConfirmReset = () => {
    setContent(initialContent);
    setAiState({ status: 'idle' });
    setSaveError(null);
    setAnalysisError(null);
    setResetConfirmOpen(false);
    toast.info(t('agree_editor_reset_toast'));
  };

  return (
    <div className="space-y-5">
      {/* Structured change requests */}
      {changeRequests.length > 0 && (
        <div className="rounded-xl border border-amber-400/25 bg-amber-950/25 px-5 py-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-amber-200">
                {t('agree_editor_requests_title')}
              </p>
              <p className="mt-1 text-xs text-amber-300/80">
                {t('agree_editor_requests_desc')}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
              {t('agree_editor_pending_count', { count: pendingRequestCount })}
            </span>
          </div>

          <div className="space-y-3">
            {changeRequests.map((request) => {
              const isPending = request.status === 'PENDING';
              const isMarkedForResolution = resolvedRequestIds.includes(request.id);
              const isResolvedNow = request.status === 'RESOLVED';
              const reqStatusLabel = isResolvedNow
                ? t('agree_req_status_RESOLVED')
                : isMarkedForResolution
                  ? t('agree_req_status_WILL_RESOLVE')
                  : t('agree_req_status_PENDING');

              return (
                <div
                  key={request.id}
                  className="rounded-lg border border-white/10 bg-[#131C30] px-4 py-4"
                >
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">{request.category}</p>
                      <p className="mt-1 text-sm text-white/75">{request.requestedChange}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        isResolvedNow
                          ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-400/30'
                          : isMarkedForResolution
                            ? 'bg-amber-500/20 text-amber-200 ring-1 ring-inset ring-amber-400/35'
                            : 'bg-amber-500/10 text-amber-300 ring-1 ring-inset ring-amber-400/25'
                      }`}
                    >
                      {reqStatusLabel}
                    </span>
                  </div>
                  <p className="text-sm text-white/65">
                    <span className="font-medium text-white/85">{t('agree_request_reason')}</span>{' '}
                    {request.reason}
                  </p>
                  {request.note && (
                    <p className="mt-2 text-sm text-white/65">
                      <span className="font-medium text-white/85">
                        {t('agree_editor_additional_note')}
                      </span>{' '}
                      {request.note}
                    </p>
                  )}

                  {isPending && (
                    <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg border border-amber-400/20 bg-amber-500/10 p-3">
                      <input
                        type="checkbox"
                        checked={resolvedRequestIds.includes(request.id)}
                        onChange={(event) => {
                          setResolvedRequestIds((current) =>
                            event.target.checked
                              ? [...current, request.id]
                              : current.filter((id) => id !== request.id),
                          );
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#C49A3C]"
                      />
                      <span className="text-sm text-white/75">
                        {t('agree_editor_mark_resolved')}
                      </span>
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          {resolvedRequestIds.length > 0 && (
            <p className="mt-3 text-xs font-medium text-amber-300">
              {t('agree_editor_will_resolve_count', { count: resolvedRequestIds.length })}
            </p>
          )}
        </div>
      )}

      {/* Negotiation notes */}
      {negotiationNotes && (
        <div className="rounded-xl border border-amber-400/25 bg-amber-950/25 px-5 py-4">
          <p className="mb-2 text-sm font-semibold text-amber-200">
            {t('agree_editor_tenant_note_title')}
          </p>
          <div className="rounded-lg border border-white/10 bg-[#131C30] px-4 py-3">
            <p className="whitespace-pre-wrap text-sm text-white/80">{negotiationNotes}</p>
          </div>
          <p className="mt-2 text-xs text-amber-300/80">{t('agree_editor_tenant_note_desc')}</p>
        </div>
      )}

      {/* AI Assist */}
      <div className="rounded-xl border border-sky-400/25 bg-sky-950/25 p-5">
        <div className="mb-3 flex items-center gap-2">
          <p className="text-sm font-semibold text-sky-200">{t('agree_editor_ai_title')}</p>
          <span className="text-xs font-medium text-sky-300/75">
            {t('agree_editor_ai_optional')}
          </span>
        </div>
        <p className="mb-3 text-xs text-sky-200/80">{t('agree_editor_ai_desc')}</p>

        <div className="mb-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            maxLength={1250}
            placeholder={t('agree_editor_ai_placeholder')}
            className="flex-1 rounded-lg border border-white/15 bg-[#0f172a] px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
            disabled={aiState.status === 'loading'}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAiAssist();
            }}
          />
          <button
            type="button"
            onClick={() => {
              void handleAiAssist();
            }}
            disabled={aiState.status === 'loading' || instruction.trim().length < 10}
            className="shrink-0 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2 text-sm font-semibold text-[#1C2740] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {aiState.status === 'loading' ? (
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-[#1C2740] border-t-transparent" />
                {t('agree_editor_ai_working')}
              </span>
            ) : (
              t('agree_editor_ai_btn')
            )}
          </button>
        </div>

        {aiState.status === 'suggestion' && (
          <div className="overflow-hidden rounded-lg border border-sky-400/30">
            <div className="flex items-center justify-between bg-sky-900/40 px-4 py-2">
              <p className="text-xs font-semibold text-sky-200">
                {t('agree_editor_ai_suggestion_title')}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDiscardSuggestion}
                  className="text-xs font-medium text-sky-300 transition-colors hover:text-white"
                >
                  {t('agree_editor_ai_discard')}
                </button>
                <button
                  type="button"
                  onClick={handleApplySuggestion}
                  className="rounded-md bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-3 py-1 text-xs font-semibold text-[#1C2740] transition-opacity hover:opacity-90"
                >
                  {t('agree_editor_ai_apply')}
                </button>
              </div>
            </div>
            <div className="max-h-[32rem] overflow-y-auto bg-[#1C2740]">
              <AgreementSuggestionDiff
                currentContent={content}
                suggestedContent={aiState.content}
                instruction={instruction.trim()}
              />
            </div>
          </div>
        )}

        {aiState.status === 'error' && (
          <p className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {aiState.message}
          </p>
        )}
      </div>

      {/* Agreement Text editor */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-white/85">{t('agree_editor_text_label')}</p>
            {isDirty && (
              <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300">
                {t('agree_editor_unsaved_badge')}
              </span>
            )}
          </div>
          {isDirty && (
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="text-xs text-white/50 hover:text-[#E8B84B] hover:underline"
            >
              {t('agree_editor_reset_btn')}
            </button>
          )}
        </div>

        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={30}
          className="w-full resize-y rounded-lg border border-white/15 bg-[#0f172a] px-4 py-3 font-mono text-sm leading-relaxed text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
          placeholder={t('agree_editor_placeholder')}
          spellCheck={false}
        />

        <p className="mt-1 text-xs text-white/40">
          {t('agree_editor_counts', {
            chars: content.length.toLocaleString(locale),
            lines: content.split('\n').length.toLocaleString(locale),
          })}
        </p>
        <p className="mt-2 text-xs text-white/50">{t('agree_editor_refresh_hint')}</p>
      </div>

      {/* Sticky action bar */}
      <div className="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-xl border border-white/15 bg-[#131C30]/95 px-5 py-3 shadow-xl backdrop-blur-sm">
        <div className="min-w-0 flex-1">
          {saveError && <p className="text-xs text-rose-300">{saveError}</p>}
          {analysisError && <p className="text-xs text-rose-300">{analysisError}</p>}
          {saveSuccess && (
            <p className="text-xs font-medium text-emerald-300">
              {t('agree_editor_save_success')}
            </p>
          )}
          {analysisSuccess && (
            <p className="text-xs font-medium text-emerald-300">
              {t('agree_editor_analysis_success')}
            </p>
          )}
          {!saveError && !saveSuccess && resolvedRequestIds.length > 0 && (
            <p className="text-xs font-medium text-amber-300">
              {t('agree_editor_save_pending_requests', { count: resolvedRequestIds.length })}
            </p>
          )}
          {!saveError && !saveSuccess && !analysisError && !analysisSuccess && isDirty && (
            <p className="text-xs text-amber-300">{t('agree_editor_unsaved_msg')}</p>
          )}
          {!saveError && !saveSuccess && !analysisError && !analysisSuccess && !canSave && (
            <p className="text-xs text-white/40">{t('agree_editor_clean_msg')}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            void handleRefreshAnalysis();
          }}
          disabled={isRefreshingAnalysis || isSaving || isDirty}
          className="rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isRefreshingAnalysis ? t('agree_editor_refresh_loading') : t('agree_editor_refresh_btn')}
        </button>
        <button
          type="button"
          onClick={() => {
            void handleSave();
          }}
          disabled={isSaving || !canSave}
          className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-6 py-2.5 text-sm font-semibold text-[#1C2740] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSaving ? t('agree_editor_saving') : t('agree_editor_save_btn')}
        </button>
      </div>

      <ConfirmModal
        open={resetConfirmOpen}
        title={t('agree_editor_reset_title')}
        description={t('agree_editor_reset_desc')}
        confirmLabel={t('agree_editor_reset_confirm')}
        tone="warning"
        onConfirm={handleConfirmReset}
        onCancel={() => setResetConfirmOpen(false)}
      />
    </div>
  );
}
