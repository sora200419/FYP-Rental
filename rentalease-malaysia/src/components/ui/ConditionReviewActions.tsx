'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/providers/LanguageProvider';

interface Props {
  reportId: string;
  mode?: 'initial-review' | 'counter-review';
}

type Action = 'accept' | 'correction' | 'counter' | null;

export default function ConditionReviewActions({
  reportId,
  mode = 'initial-review',
}: Props) {
  const router = useRouter();
  const { t } = useT();
  const [activeAction, setActiveAction] = useState<Action>(null);
  const [correctionNote, setCorrectionNote] = useState('');
  const [counterNote, setCounterNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAccept = async () => {
    setLoading(true);
    setError(null);
    setActiveAction('accept');
    try {
      const res = await fetch(`/api/condition-reports/${reportId}/accept`, {
        method: 'PATCH',
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('cond_rev_err_failed'));
        return;
      }
      router.refresh();
    } catch {
      setError(t('cond_rev_err_failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleRequestCorrection = async () => {
    if (!correctionNote.trim()) {
      setError(t('cond_rev_err_note'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/condition-reports/${reportId}/request-correction`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ correctionNote: correctionNote.trim() }),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('cond_rev_err_failed'));
        return;
      }
      router.refresh();
    } catch {
      setError(t('cond_rev_err_failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleCounterEvidence = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/condition-reports/${reportId}/counter-evidence`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ counterNote: counterNote.trim() || null }),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('cond_rev_err_failed'));
        return;
      }
      router.refresh();
    } catch {
      setError(t('cond_rev_err_failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleFinalizeDispute = async () => {
    setLoading(true);
    setError(null);
    setActiveAction('counter');
    try {
      const res = await fetch(
        `/api/condition-reports/${reportId}/finalize-dispute`,
        {
          method: 'PATCH',
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('cond_rev_err_failed'));
        return;
      }
      router.refresh();
    } catch {
      setError(t('cond_rev_err_failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-white/70">
        {mode === 'counter-review'
          ? t('cond_rev_prompt_counter')
          : t('cond_rev_prompt_initial')}
      </p>

      <div className="rounded-lg border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#4ade80]">
              {mode === 'counter-review'
                ? t('cond_rev_accept_counter_title')
                : t('cond_rev_accept_title')}
            </p>
            <p className="mt-0.5 text-xs text-[#4ade80]">
              {t('cond_rev_accept_desc')}
            </p>
          </div>
          <button
            onClick={() => { void handleAccept(); }}
            disabled={loading}
            className="ml-4 shrink-0 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:opacity-50"
          >
            {loading && activeAction === 'accept' ? t('cond_rev_accepting') : t('cond_rev_accept_btn')}
          </button>
        </div>
      </div>

      {mode === 'initial-review' && (
        <>
          <div className="rounded-lg border border-[rgba(251,191,36,0.25)] bg-[rgba(251,191,36,0.08)] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#E8B84B]">
                  {t('cond_rev_correction_title')}
                </p>
                <p className="mt-0.5 text-xs text-[#E8B84B]">
                  {t('cond_rev_correction_desc')}
                </p>
              </div>
              <button
                onClick={() =>
                  setActiveAction(
                    activeAction === 'correction' ? null : 'correction',
                  )
                }
                className="ml-4 shrink-0 rounded-lg border border-amber-400 px-4 py-2 text-sm font-medium text-[#E8B84B] transition-colors hover:bg-[rgba(251,191,36,0.08)]"
              >
                {t('cond_rev_correction_toggle')}
              </button>
            </div>
            {activeAction === 'correction' && (
              <div className="mt-3 space-y-2">
                <textarea
                  value={correctionNote}
                  onChange={(e) => setCorrectionNote(e.target.value)}
                  placeholder={t('cond_rev_correction_ph')}
                  rows={3}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white transition-colors placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0"
                />
                <button
                  onClick={() => { void handleRequestCorrection(); }}
                  disabled={loading}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
                >
                  {loading && activeAction === 'correction'
                    ? t('cond_rev_correction_sending')
                    : t('cond_rev_correction_send')}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#f87171]">
                  {t('cond_rev_counter_title')}
                </p>
                <p className="mt-0.5 text-xs text-[#f87171]">
                  {t('cond_rev_counter_desc')}
                </p>
              </div>
              <button
                onClick={() =>
                  setActiveAction(activeAction === 'counter' ? null : 'counter')
                }
                className="ml-4 shrink-0 rounded-lg border border-[rgba(248,113,113,0.25)] px-4 py-2 text-sm font-medium text-[#f87171] transition-colors hover:bg-[rgba(248,113,113,0.08)]"
              >
                {t('cond_rev_counter_toggle')}
              </button>
            </div>
            {activeAction === 'counter' && (
              <div className="mt-3 space-y-2">
                <textarea
                  value={counterNote}
                  onChange={(e) => setCounterNote(e.target.value)}
                  placeholder={t('cond_rev_counter_ph')}
                  rows={3}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white transition-colors placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0"
                />
                <button
                  onClick={() => { void handleCounterEvidence(); }}
                  disabled={loading}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                >
                  {loading && activeAction === 'counter'
                    ? t('cond_rev_counter_sending')
                    : t('cond_rev_counter_send')}
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {mode === 'counter-review' && (
        <div className="rounded-lg border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#f87171]">
                {t('cond_rev_keep_title')}
              </p>
              <p className="mt-0.5 text-xs text-[#f87171]">
                {t('cond_rev_keep_desc')}
              </p>
            </div>
            <button
              onClick={() => { void handleFinalizeDispute(); }}
              disabled={loading}
              className="ml-4 shrink-0 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
            >
              {loading && activeAction === 'counter'
                ? t('cond_rev_keeping')
                : t('cond_rev_keep_btn')}
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-2 text-xs text-[#f87171]">{error}</p>}
    </div>
  );
}
