'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useT } from '@/components/providers/LanguageProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { safeParseJson } from '@/lib/safeJson';

export interface AnchorPanelItem {
  id: string;
  referenceCode: string;
  recordType: string;
  entityId: string;
  label: string;
  payloadHash: string;
  txHash: string | null;
  status: 'PENDING' | 'BROADCAST' | 'CONFIRMED' | 'FAILED' | 'LEGACY';
  blockNumber: number | null;
  blockTimestamp: string | null;
  lastError: string | null;
  createdAt: string;
  isLegacyFallback?: boolean;
}

interface Props {
  tenancyId: string;
  initialAnchors: AnchorPanelItem[];
  readOnly?: boolean;
}

const STATUS_BADGE: Record<AnchorPanelItem['status'], string> = {
  CONFIRMED: 'border-[rgba(74,222,128,0.35)] bg-[rgba(74,222,128,0.1)] text-[#86efac]',
  BROADCAST: 'border-[rgba(251,191,36,0.35)] bg-[rgba(251,191,36,0.1)] text-[#fde68a]',
  PENDING: 'border-white/15 bg-white/5 text-white/65',
  FAILED: 'border-[rgba(248,113,113,0.35)] bg-[rgba(248,113,113,0.1)] text-[#fca5a5]',
  LEGACY: 'border-[rgba(196,154,60,0.35)] bg-[rgba(196,154,60,0.1)] text-[#E8B84B]',
};

function shortHex(value: string, start = 10, end = 8): string {
  if (value.length <= start + end + 3) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

export default function TenancyBlockchainPanel({
  tenancyId,
  initialAnchors,
  readOnly = false,
}: Props) {
  const { t } = useT();
  const toast = useToast();
  const [anchors, setAnchors] = useState<AnchorPanelItem[]>(initialAnchors);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [verifyMsg, setVerifyMsg] = useState<Record<string, { ok: boolean; text: string }>>({});

  const updateAnchorInList = (updated: AnchorPanelItem) => {
    setAnchors((prev) => {
      const idx = prev.findIndex(
        (a) =>
          a.id === updated.id ||
          (a.isLegacyFallback &&
            a.recordType === updated.recordType &&
            a.entityId === updated.entityId),
      );
      if (idx === -1) return [...prev, updated];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  };

  const handleAction = async (
    anchor: AnchorPanelItem,
    action: 'verify' | 'retry',
  ) => {
    setBusyId(`${action}:${anchor.id}`);
    try {
      const payload = anchor.isLegacyFallback
        ? { action: 'retry', backfillAgreement: true }
        : { action, anchorId: anchor.id };
      const res = await fetch(
        `/api/tenancies/${encodeURIComponent(tenancyId)}/anchors`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = await safeParseJson<{
        anchor?: AnchorPanelItem;
        dbIntegrityValid?: boolean;
        chain?: { status: string; message: string } | null;
        message?: string;
        error?: string;
      }>(res);

      if (!res.ok) {
        toast.error(data?.error ?? 'Action failed.');
        return;
      }

      if (data?.anchor) {
        updateAnchorInList(data.anchor);
      }

      if (action === 'verify') {
        const isValid =
          data?.dbIntegrityValid === true &&
          (data.chain?.status === 'VERIFIED' || !data.chain);
        const text = !data?.dbIntegrityValid
          ? t('chain_db_invalid')
          : data.chain?.message ?? t('chain_db_valid');
        setVerifyMsg((prev) => ({
          ...prev,
          [anchor.id]: { ok: isValid, text },
        }));
        if (isValid && data?.chain?.status === 'VERIFIED') {
          toast.success(t('chain_status_VERIFIED'));
        } else if (!data?.dbIntegrityValid || data?.chain?.status === 'MISMATCH') {
          toast.error(t('chain_status_MISMATCH'));
        } else {
          toast.info(text);
        }
      } else {
        toast.info(data?.message ?? t('chain_retry_success'));
      }
    } catch {
      toast.error('Network error while contacting blockchain anchor service.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied SHA-256 fingerprint.');
    } catch {
      toast.error('Could not copy to clipboard.');
    }
  };

  return (
    <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.2)] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold text-[#E8B84B] uppercase tracking-wider">
            {t('evidence_panel_title')}
          </h2>
          <p className="text-xs text-white/50 mt-1">{t('evidence_panel_subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={`/api/tenancies/${encodeURIComponent(tenancyId)}/evidence-bundle`}
            download
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-3 py-1.5 text-xs font-bold text-[#1C2740] hover:opacity-90 transition-opacity"
          >
            {t('evidence_download_pdf')}
          </a>
          <a
            href={`/api/tenancies/${encodeURIComponent(tenancyId)}/evidence-bundle?format=json`}
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/80 hover:bg-white/10 transition-colors"
          >
            {t('evidence_download_json')}
          </a>
        </div>
      </div>

      {anchors.length === 0 ? (
        <p className="text-xs text-white/45 rounded-lg border border-white/10 bg-[#0f172a]/50 px-4 py-3">
          {t('evidence_no_anchors')}
        </p>
      ) : (
        <div className="divide-y divide-white/8 rounded-lg border border-white/10 bg-[#0f172a]/45">
          {anchors.map((a) => {
            const statusKey = `evidence_anchor_status_${a.status}` as
              | 'evidence_anchor_status_PENDING'
              | 'evidence_anchor_status_BROADCAST'
              | 'evidence_anchor_status_CONFIRMED'
              | 'evidence_anchor_status_FAILED'
              | 'evidence_anchor_status_LEGACY';
            const canRetry =
              !a.txHash && (a.status === 'PENDING' || a.status === 'FAILED' || a.isLegacyFallback);
            const publicHref = a.txHash
              ? `/verify?tx=${encodeURIComponent(a.txHash)}`
              : `/verify?hash=${encodeURIComponent(a.payloadHash)}`;
            const feedback = verifyMsg[a.id];

            return (
              <div key={a.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{a.label}</p>
                    <p className="text-[11px] font-mono text-white/40">{a.referenceCode}</p>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[a.status]}`}
                  >
                    {t(statusKey)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/60">
                  <span className="font-mono">
                    SHA-256: {shortHex(a.payloadHash)}
                  </span>
                  <button
                    type="button"
                    onClick={() => { void handleCopy(a.payloadHash); }}
                    className="text-[#E8B84B] hover:underline"
                  >
                    Copy
                  </button>
                  {a.txHash && (
                    <a
                      href={`https://sepolia.etherscan.io/tx/${encodeURIComponent(a.txHash)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[#C49A3C] hover:underline"
                    >
                      Tx: {shortHex(a.txHash, 8, 6)}
                    </a>
                  )}
                  {a.blockNumber !== null && (
                    <span>
                      {t('chain_block_label')} #{a.blockNumber.toLocaleString('en-MY')}
                      {a.blockTimestamp
                        ? ` · ${new Date(a.blockTimestamp).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })}`
                        : ''}
                    </span>
                  )}
                </div>

                {a.lastError && !a.txHash && (
                  <p className="text-[11px] text-[#fca5a5]">{a.lastError}</p>
                )}

                {feedback && (
                  <p
                    className={`text-[11px] font-medium ${
                      feedback.ok ? 'text-[#86efac]' : 'text-[#fde68a]'
                    }`}
                  >
                    {feedback.text}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {!readOnly && !a.isLegacyFallback && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => { void handleAction(a, 'verify'); }}
                      className="rounded-md border border-[rgba(196,154,60,0.35)] bg-[rgba(196,154,60,0.1)] px-2.5 py-1 text-[11px] font-semibold text-[#E8B84B] hover:bg-[rgba(196,154,60,0.2)] disabled:opacity-50"
                    >
                      {busyId === `verify:${a.id}` ? t('chain_verifying') : t('chain_verify_btn')}
                    </button>
                  )}
                  {!readOnly && canRetry && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => { void handleAction(a, 'retry'); }}
                      className="rounded-md border border-white/20 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-white/85 hover:bg-white/10 disabled:opacity-50"
                    >
                      {busyId === `retry:${a.id}` ? t('chain_retrying') : t('chain_retry_btn')}
                    </button>
                  )}
                  <Link
                    href={publicHref}
                    className="text-[11px] font-medium text-white/55 hover:text-[#E8B84B] underline underline-offset-2"
                  >
                    {t('chain_open_public_verify')}
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {readOnly && (
        <p className="text-[11px] text-[#E8B84B]/85">{t('corp_readonly_chain_note')}</p>
      )}
    </div>
  );
}
