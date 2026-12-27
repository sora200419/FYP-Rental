import { Suspense } from 'react';
import Link from 'next/link';
import VerifyEmailClient from './VerifyEmailClient';

export const dynamic = 'force-dynamic';

export default function VerifyEmailPage() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0f172a] flex items-center justify-center px-4 py-12">
      <div className="pointer-events-none absolute -top-24 -right-24">
        <div className="h-[400px] w-[400px] rounded-full border border-[rgba(196,154,60,0.08)]" />
        <div className="absolute inset-10 rounded-full border border-[rgba(196,154,60,0.06)]" />
        <div className="absolute inset-20 rounded-full border border-[rgba(196,154,60,0.04)]" />
      </div>
      <div className="pointer-events-none absolute -bottom-16 -left-16">
        <div className="h-[300px] w-[300px] rounded-full border border-[rgba(196,154,60,0.06)]" />
        <div className="absolute inset-8 rounded-full bg-[rgba(196,154,60,0.02)]" />
      </div>

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[rgba(196,154,60,0.25)] bg-[rgba(28,39,64,0.75)] p-8 shadow-2xl backdrop-blur-md">
        <div className="mb-8 text-center">
          <Link href="/" className="inline-block group">
            <p className="font-serif text-base font-bold tracking-[0.3em] text-[#C49A3C] group-hover:text-[#E8B84B] uppercase transition-colors">
              RentalEase
            </p>
            <div className="mx-auto mt-2 h-px w-10 bg-gradient-to-r from-transparent via-[#C49A3C] to-transparent" />
            <p className="mt-2 text-[10px] uppercase tracking-widest text-white/30">Malaysia</p>
          </Link>
        </div>

        <Suspense
          fallback={
            <p className="text-center text-sm text-white/50">Checking verification link…</p>
          }
        >
          <VerifyEmailClient />
        </Suspense>

        <p className="mt-6 text-center text-xs text-white/35">
          <Link href="/" className="hover:text-[#C49A3C] transition-colors">
            &larr; Back to Home
          </Link>
        </p>
      </div>
    </div>
  );
}
