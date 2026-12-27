'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { safeParseJson } from '@/lib/safeJson';

type VerifyState = 'checking' | 'verified' | 'invalid' | 'missing';

export default function VerifyEmailClient() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const attemptedTokenRef = useRef<string | null>(null);

  const [state, setState] = useState<VerifyState>(token ? 'checking' : 'missing');
  const [errorMessage, setErrorMessage] = useState<string>(
    'This verification link is invalid or has expired.',
  );

  const [email, setEmail] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [resendDone, setResendDone] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setState('missing');
      return;
    }
    // Guard against React StrictMode double-mount consuming a single-use token twice.
    if (attemptedTokenRef.current === token) return;
    attemptedTokenRef.current = token;

    let cancelled = false;
    setState('checking');

    void (async () => {
      try {
        const res = await fetch('/api/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const data = await safeParseJson<{ success?: boolean; error?: string }>(res);
        if (cancelled) return;
        if (res.ok && data?.success) {
          setState('verified');
        } else {
          setErrorMessage(data?.error ?? 'This verification link is invalid or has expired.');
          setState('invalid');
        }
      } catch {
        if (cancelled) return;
        setErrorMessage('Network error while verifying your email. Please try again.');
        setState('invalid');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setResendError(null);
    setResendDone(false);

    try {
      const res = await fetch('/api/verify-email/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await safeParseJson<{ success?: boolean; error?: string }>(res);
      if (!res.ok) {
        setResendError(data?.error ?? 'Could not send a new verification link.');
        return;
      }
      setResendDone(true);
    } catch {
      setResendError('Network error. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  if (state === 'checking') {
    return (
      <div className="text-center py-6 space-y-3">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#C49A3C] border-t-transparent" />
        <h1 className="text-lg font-bold text-white">Verifying your email…</h1>
        <p className="text-sm text-white/50">Please hold on while we confirm your link.</p>
      </div>
    );
  }

  if (state === 'verified') {
    return (
      <div className="text-center space-y-5">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[rgba(74,222,128,0.3)] bg-[rgba(74,222,128,0.1)] text-[#4ade80]">
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Email verified</h1>
          <p className="mt-2 text-sm text-white/60 leading-relaxed">
            Your email address has been confirmed. You will now receive tenancy alerts, rent reminders,
            LHDN stamping notices, and password recovery emails.
          </p>
        </div>
        <div className="flex flex-col gap-2.5 pt-2">
          <Link
            href="/login?emailVerified=true"
            className="w-full rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] py-2.5 text-sm font-bold text-[#1C2740] hover:opacity-90 transition-opacity"
          >
            Continue to Sign In
          </Link>
          <Link
            href="/dashboard"
            className="w-full rounded-lg border border-white/15 bg-white/5 py-2.5 text-sm font-medium text-white/80 hover:bg-white/10 transition-colors"
          >
            Open Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.08)] text-[#f87171]">
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h1 className="text-xl font-bold text-white">
          {state === 'missing' ? 'Verify your email address' : 'Verification link invalid'}
        </h1>
        <p className="mt-2 text-sm text-white/55">
          {state === 'missing'
            ? 'Enter your email address below to receive a fresh 24-hour verification link.'
            : errorMessage}
        </p>
      </div>

      {resendDone ? (
        <div className="rounded-lg border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] px-4 py-3 text-sm text-[#4ade80]">
          If an unverified account exists for that email address, a new verification link has been sent.
        </div>
      ) : (
        <form onSubmit={(e) => void handleResend(e)} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-white/40">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none transition-colors"
            />
          </div>

          {resendError && (
            <p className="rounded-lg border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-3 py-2 text-xs text-[#f87171]">
              {resendError}
            </p>
          )}

          <button
            type="submit"
            disabled={isSending}
            className="w-full rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] py-2.5 text-sm font-bold text-[#1C2740] transition-opacity disabled:opacity-50 hover:opacity-90"
          >
            {isSending ? 'Sending…' : 'Send New Verification Link'}
          </button>
        </form>
      )}

      <p className="text-center text-sm text-white/45">
        <Link href="/login" className="text-[#C49A3C] hover:text-[#E8B84B] transition-colors">
          Back to Sign In
        </Link>
      </p>
    </div>
  );
}
