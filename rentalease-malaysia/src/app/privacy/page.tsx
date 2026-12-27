import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy Policy (PDPA 2010) — RentalEase Malaysia',
  description:
    'How RentalEase Malaysia collects, protects, processes, and retains personal data under the Personal Data Protection Act 2010 (Act 709).',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#0f172a] text-white">
      <header className="border-b border-[rgba(196,154,60,0.16)] bg-[#0b1120]/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/" className="group flex items-center gap-2">
            <span className="font-serif text-base font-bold tracking-[0.22em] text-[#C49A3C] group-hover:text-[#E8B84B] uppercase transition-colors">
              RentalEase
            </span>
            <span className="text-[10px] uppercase tracking-widest text-white/35">Malaysia</span>
          </Link>
          <div className="flex items-center gap-4 text-xs font-medium">
            <Link href="/terms" className="text-white/60 hover:text-[#E8B84B] transition-colors">
              Terms of Service
            </Link>
            <Link href="/login" className="text-[#E8B84B] hover:underline">
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12 space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C49A3C]">
            PDPA 2010 (Act 709) Notice
          </p>
          <h1 className="mt-2 font-serif text-3xl font-bold text-white">Privacy Policy</h1>
          <p className="mt-2 text-sm text-white/50">
            Last updated: 27 December 2026 · Applies to all landlords, tenants, corporate signatories, and administrators using RentalEase Malaysia.
          </p>
        </div>

        <div className="space-y-6 rounded-2xl border border-[rgba(196,154,60,0.18)] bg-[#1C2740]/70 p-6 sm:p-8 text-sm leading-relaxed text-white/75">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">1. Personal Data We Collect</h2>
            <p>
              To facilitate residential and corporate tenancies in Malaysia, we collect account and identity
              information you provide directly: full name, email address, phone number, Malaysian IC (MyKad)
              number, encrypted password hash, optional bank payout details and DuitNow QR code, property
              ownership records, tenancy terms, rent/deposit payment slips, LHDN e-Duti Setem certificates,
              condition report photographs (with non-GPS EXIF timestamps and camera model only), utility
              meter readings, and in-platform messages.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">2. Private File Storage &amp; Access Controls</h2>
            <p>
              Sensitive documents — including MyKad KYC images and selfies, signed hard-copy agreements,
              bank/DuitNow transfer slips, DuitNow QR codes, refund proofs, LHDN stamp certificates, and
              condition report photographs — are stored as authenticated private assets and served strictly
              through permission-checked streaming endpoints (<code className="text-[#E8B84B]">/api/files/*</code>)
              with <code className="text-[#E8B84B]">Cache-Control: private, no-store</code> headers. Only
              authorised parties to the tenancy and platform administrators can access them.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">3. AI Agreement Drafting &amp; Redaction Notice</h2>
            <p>
              When a landlord invokes AI agreement drafting, editing assistance, or plain-language EN/BM
              summary generation, tenancy details are processed by Anthropic (Claude API). Before any prompt
              leaves our server, Malaysian IC (MyKad) numbers are automatically redacted and replaced with
              placeholders, then restored only on our server inside the final agreement. However, non-IC
              details such as names, email addresses, phone numbers, property addresses, and commercial
              tenancy terms are still transmitted to the AI provider solely to generate and analyse the
              requested draft. By registering and using AI features, you acknowledge and consent to this
              processing.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">4. Public Blockchain Anchoring (No PII On-Chain)</h2>
            <p>
              Integrity anchors broadcast to the Ethereum Sepolia public testnet contain only a prefixed
              SHA-256 cryptographic hash (for example, <code className="text-[#E8B84B]">RentalEase:sha256:…</code>).
              No personal names, MyKad numbers, bank account numbers, addresses, emails, PDFs, or photographs
              are ever written to any blockchain.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">5. Service Providers &amp; Cross-Border Transfers</h2>
            <p>
              RentalEase Malaysia relies on trusted cloud processors solely to operate the service: PostgreSQL
              database hosting, Cloudinary (media and private document storage), Anthropic (AI drafting and
              analysis), Resend (transactional email and reminders), Upstash Redis (rate limiting and
              distributed locking), and Ethereum Sepolia RPC providers (public hash anchoring). Some
              providers operate outside Malaysia; transfers are made solely to fulfil tenancy workflow
              services you request.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">6. Data Retention</h2>
            <p>
              We retain active tenancy agreements, receipts, LHDN stamping records, condition reports, and
              immutable audit logs for the duration of the tenancy and up to seven (7) years thereafter to
              support statutory tax, accounting, and dispute-resolution requirements in Malaysia. Expired
              one-time password reset and email verification tokens are purged on replacement or expiry.
              Unverified accounts that are deleted by an administrator are soft-deleted immediately and
              excluded from authentication while preserving legally relevant audit snapshots (without
              password hashes).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">7. Your Rights Under PDPA 2010</h2>
            <p>
              Under the Personal Data Protection Act 2010 (Act 709), you have the right to request access to
              your personal data, request correction of inaccurate information (editable on your profile page
              prior to KYC lock), withdraw consent for non-essential processing, or request account review
              by contacting the platform administrator. Note that withdrawing consent for core tenancy records
              may prevent continuation of active tenancies on the platform.
            </p>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-white/45">
          <Link href="/" className="hover:text-[#E8B84B] transition-colors">
            &larr; Back to Home
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-[#E8B84B] transition-colors">
              Terms of Service
            </Link>
            <Link href="/verify" className="hover:text-[#E8B84B] transition-colors">
              Public Verify Portal
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
