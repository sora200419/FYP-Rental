'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
    console.error('Global error boundary caught:', error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-[#0f172a] text-white flex items-center justify-center px-4">
        <div className="max-w-md w-full text-center bg-[#1C2740] border border-[rgba(196,154,60,0.25)] rounded-2xl shadow-2xl p-10 space-y-5">
          <h1 className="font-serif text-2xl font-bold text-white">
            RentalEase Malaysia encountered an error
          </h1>
          <p className="text-sm text-white/60 leading-relaxed">
            An unexpected application error occurred. Please try reloading the page.
          </p>
          {error.digest && (
            <p className="text-xs text-white/40 font-mono break-all rounded-lg bg-white/[0.04] border border-white/10 px-3 py-2">
              Reference: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={() => reset()}
            className="w-full rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] py-2.5 text-sm font-bold text-[#1C2740] hover:opacity-90 transition-opacity"
          >
            Try Again
          </button>
        </div>
      </body>
    </html>
  );
}
