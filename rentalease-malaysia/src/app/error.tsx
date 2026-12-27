'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import * as Sentry from '@sentry/nextjs';

/*
 * Generic error boundary for the application. Next.js automatically uses
 * `src/app/error.tsx` as the catch-all for errors thrown during rendering
 * of any page or server component. It must be a client component because
 * the `reset` function it receives is a client-side callback that clears
 * the error state and re-renders the failed segment.
 *
 * The `error.digest` field is an anonymized hash of the underlying error
 * that Next.js generates for server-side errors. Showing this to the user
 * lets them reference it in a support request without exposing the raw
 * error message, which might contain sensitive details like stack traces.
 *
 * Uncaught errors are forwarded to Sentry when SENTRY_DSN / NEXT_PUBLIC_SENTRY_DSN
 * is configured (PDPA-scrubbed) and logged to the browser console.
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Log the full error object to the console on mount so we have the stack
  // trace available for debugging even though the user only sees the digest.
  useEffect(() => {
    Sentry.captureException(error);
    console.error('Page error boundary caught:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#0f172a] flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center bg-[#1C2740] border border-[rgba(196,154,60,0.2)] rounded-2xl shadow-2xl p-10">
        <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-[rgba(251,191,36,0.1)] border border-[rgba(251,191,36,0.25)] flex items-center justify-center">
          <svg className="w-7 h-7 text-[#E8B84B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h1 className="font-serif text-2xl font-bold text-white mb-2">
          Something went wrong
        </h1>
        <p className="text-sm text-white/55 mb-6 leading-relaxed">
          An unexpected error occurred while loading this page. You can try
          again, or return to your dashboard.
        </p>

        {error.digest && (
          <p className="text-xs text-white/35 font-mono mb-6 break-all rounded-lg bg-white/[0.03] border border-white/10 px-3 py-2">
            Reference: {error.digest}
          </p>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] hover:opacity-90 text-[#1C2740] text-sm font-bold px-4 py-3 rounded-lg transition-opacity"
          >
            Try again
          </button>
          <Link
            href="/dashboard"
            className="flex-1 border border-white/15 text-white/75 hover:bg-white/5 text-sm font-semibold px-4 py-3 rounded-lg transition-colors"
          >
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
