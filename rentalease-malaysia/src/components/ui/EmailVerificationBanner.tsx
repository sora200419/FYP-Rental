'use client';

import { useState } from 'react';
import { useT } from '@/components/providers/LanguageProvider';
import { safeParseJson } from '@/lib/safeJson';

interface Props {
  compact?: boolean;
}

export default function EmailVerificationBanner({ compact = false }: Props) {
  const { t } = useT();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'already' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleResend = async () => {
    setStatus('sending');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/verify-email/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await safeParseJson<{ alreadyVerified?: boolean; error?: string }>(res);
      if (!res.ok) {
        setStatus('error');
        setErrorMsg(data?.error ?? t('email_verify_error'));
        return;
      }
      setStatus(data?.alreadyVerified ? 'already' : 'sent');
    } catch {
      setStatus('error');
      setErrorMsg(t('email_verify_error'));
    }
  };

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleResend()}
          disabled={status === 'sending' || status === 'sent' || status === 'already'}
          className="text-xs font-medium text-[#C49A3C] hover:text-[#E8B84B] disabled:opacity-60 transition-colors"
        >
          {status === 'sending'
            ? t('email_verify_resending')
            : status === 'sent'
              ? t('email_verify_sent')
              : status === 'already'
                ? t('email_verify_already')
                : t('email_verify_resend')}
        </button>
        {status === 'error' && errorMsg && (
          <span className="text-xs text-[#f87171]">{errorMsg}</span>
        )}
      </div>
    );
  }

  return (
    <div className="mb-4 flex items-start gap-3 rounded-lg border border-[rgba(196,154,60,0.28)] bg-[rgba(196,154,60,0.08)] px-4 py-3 text-sm text-[#E8B84B]">
      <svg
        className="mt-0.5 h-4 w-4 shrink-0 text-[#E8B84B]"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
        />
      </svg>
      <div className="flex-1">
        <p className="font-semibold">{t('email_verify_banner_title')}</p>
        <p className="mt-0.5 text-xs text-[#E8B84B]/90 leading-relaxed">
          {t('email_verify_banner_body')}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={status === 'sending' || status === 'sent' || status === 'already'}
            className="text-xs font-semibold underline hover:opacity-80 disabled:opacity-60 disabled:no-underline"
          >
            {status === 'sending' ? t('email_verify_resending') : t('email_verify_resend')}
          </button>
          {status === 'sent' && (
            <span className="text-xs text-[#4ade80]">{t('email_verify_sent')}</span>
          )}
          {status === 'already' && (
            <span className="text-xs text-[#4ade80]">{t('email_verify_already')}</span>
          )}
          {status === 'error' && errorMsg && (
            <span className="text-xs text-[#f87171]">{errorMsg}</span>
          )}
        </div>
      </div>
    </div>
  );
}
