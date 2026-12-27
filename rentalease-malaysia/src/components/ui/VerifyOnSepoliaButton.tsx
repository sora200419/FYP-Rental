'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useT } from '@/components/providers/LanguageProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { safeParseJson } from '@/lib/safeJson';

interface ChainVerificationResponse {
  agreementId: string;
  dbIntegrityValid: boolean;
  storedHash: string | null;
  recomputedHash: string;
  chain: {
    status:
      | 'VERIFIED'
      | 'MISMATCH'
      | 'PENDING'
      | 'NOT_FOUND'
      | 'NOT_ANCHORED'
      | 'UNCONFIGURED'
      | 'ERROR';
    txHash: string | null;
    etherscanUrl: string | null;
    blockNumber: number | null;
    blockTimestamp: string | null;
    onChainHash: string | null;
    signerMatchesPlatform: boolean | null;
    message: string;
  };
}

interface Props {
  agreementId: string;
  hasTxHash?: boolean;
}

const STATUS_STYLE: Record<ChainVerificationResponse['chain']['status'], string> = {
  VERIFIED: 'border-[rgba(74,222,128,0.35)] bg-[rgba(74,222,128,0.08)] text-[#86efac]',
  MISMATCH: 'border-[rgba(248,113,113,0.35)] bg-[rgba(248,113,113,0.1)] text-[#fca5a5]',
  PENDING: 'border-[rgba(251,191,36,0.35)] bg-[rgba(251,191,36,0.08)] text-[#fde68a]',
  NOT_FOUND: 'border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.08)] text-[#fca5a5]',
  NOT_ANCHORED: 'border-white/15 bg-white/5 text-white/70',
  UNCONFIGURED: 'border-[rgba(196,154,60,0.3)] bg-[rgba(196,154,60,0.08)] text-[#E8B84B]',
  ERROR: 'border-[rgba(251,191,36,0.3)] bg-[rgba(251,191,36,0.08)] text-[#fde68a]',
};

export default function VerifyOnSepoliaButton({ agreementId, hasTxHash = true }: Props) {
  const { t } = useT();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [result, setResult] = useState<ChainVerificationResponse | null>(null);

  const handleVerify = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/agreements/${encodeURIComponent(agreementId)}/verify-chain`, {
        cache: 'no-store',
      });
      const data = await safeParseJson<ChainVerificationResponse & { error?: string }>(res);
      if (!res.ok || !data?.chain) {
        toast.error(data?.error ?? 'Could not verify agreement on-chain.');
        return;
      }
      setResult(data);
      if (data.chain.status === 'VERIFIED' && data.dbIntegrityValid) {
        toast.success(t('chain_status_VERIFIED'));
      } else if (data.chain.status === 'MISMATCH' || !data.dbIntegrityValid) {
        toast.error(t('chain_status_MISMATCH'));
      } else {
        toast.info(data.chain.message);
      }
    } catch {
      toast.error('Network error while contacting verification endpoint.');
    } finally {
      setLoading(false);
    }
  };

  const handleRetryAnchor = async () => {
    setRetrying(true);
    try {
      const res = await fetch(`/api/agreements/${encodeURIComponent(agreementId)}/verify-chain`, {
        method: 'POST',
      });
      const data = await safeParseJson<{
        ok?: boolean;
        error?: string | null;
        txHash?: string | null;
      }>(res);
      if (!res.ok) {
        toast.error(data?.error ?? 'Could not retry anchoring.');
        return;
      }
      if (data?.ok) {
        toast.success(t('chain_retry_success'));
        await handleVerify();
      } else {
        toast.info(data?.error ?? 'Anchor is still pending.');
      }
    } catch {
      toast.error('Network error while retrying blockchain anchor.');
    } finally {
      setRetrying(false);
    }
  };

  const statusTitleKey = result
    ? (`chain_status_${result.chain.status}` as
        | 'chain_status_VERIFIED'
        | 'chain_status_MISMATCH'
        | 'chain_status_PENDING'
        | 'chain_status_NOT_FOUND'
        | 'chain_status_NOT_ANCHORED'
        | 'chain_status_UNCONFIGURED'
        | 'chain_status_ERROR')
    : null;

  const showRetryButton =
    !hasTxHash ||
    result?.chain.status === 'NOT_ANCHORED' ||
    result?.chain.status === 'ERROR';

  const publicVerifyHref = result?.chain.txHash
    ? `/verify?tx=${encodeURIComponent(result.chain.txHash)}`
    : result?.storedHash
      ? `/verify?hash=${encodeURIComponent(result.storedHash)}`
      : '/verify';

  return (
    <div className="pt-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => { void handleVerify(); }}
          disabled={loading || retrying}
          className="inline-flex items-center gap-2 rounded-lg border border-[rgba(196,154,60,0.4)] bg-[rgba(196,154,60,0.12)] px-4 py-2 text-xs font-semibold text-[#E8B84B] transition-colors hover:bg-[rgba(196,154,60,0.2)] disabled:opacity-50"
        >
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
            />
          </svg>
          {loading ? t('chain_verifying') : t('chain_verify_btn')}
        </button>

        {showRetryButton && (
          <button
            type="button"
            onClick={() => { void handleRetryAnchor(); }}
            disabled={loading || retrying}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white/85 transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            {retrying ? t('chain_retrying') : t('chain_retry_btn')}
          </button>
        )}
      </div>

      {result && statusTitleKey && (
        <div
          className={`mt-3 rounded-xl border p-4 text-xs space-y-2 ${STATUS_STYLE[result.chain.status]}`}
        >
          <p className="font-semibold text-sm">{t(statusTitleKey)}</p>
          <p className="opacity-90 leading-relaxed">{result.chain.message}</p>

          <div className="pt-1 space-y-1 text-[11px] opacity-90">
            <p className={result.dbIntegrityValid ? 'text-[#86efac]' : 'text-[#fca5a5]'}>
              {result.dbIntegrityValid ? t('chain_db_valid') : t('chain_db_invalid')}
            </p>
            {result.chain.blockNumber !== null && (
              <p>
                {t('chain_block_label')}: #{result.chain.blockNumber.toLocaleString('en-MY')}
                {result.chain.blockTimestamp
                  ? ` · ${t('chain_time_label')}: ${new Date(result.chain.blockTimestamp).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })}`
                  : ''}
              </p>
            )}
            {result.chain.signerMatchesPlatform !== null && (
              <p className={result.chain.signerMatchesPlatform ? 'text-[#86efac]' : 'text-[#fca5a5]'}>
                {result.chain.signerMatchesPlatform
                  ? t('chain_wallet_match')
                  : t('chain_wallet_mismatch')}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              {result.chain.etherscanUrl && (
                <a
                  href={result.chain.etherscanUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block font-semibold underline hover:opacity-80"
                >
                  {t('chain_open_etherscan')}
                </a>
              )}
              <Link
                href={publicVerifyHref}
                className="inline-block font-semibold underline hover:opacity-80"
              >
                {t('chain_open_public_verify')}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
