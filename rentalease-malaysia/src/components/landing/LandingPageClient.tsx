'use client';

import { useState } from 'react';
import Link from 'next/link';
import StampDutyCalculator from '@/components/ui/StampDutyCalculator';
import type { Language } from '@/lib/i18n';

interface Props {
  isAuthenticated: boolean;
  initialLang?: Language;
}

const COPY = {
  en: {
    signIn: 'Sign In',
    getStarted: 'Get Started',
    goDashboard: 'Go to Dashboard',
    navFeatures: 'Features',
    navCalculator: 'Stamp Duty',
    navRoles: 'For You',
    navVerify: 'Verify',
    heroTitle: 'Malaysian tenancies, drafted clearly and proven on-chain.',
    heroSub:
      'RentalEase Malaysia brings AI-assisted tenancy agreements, IC-masked PDPA privacy, DuitNow payment tracking, photo condition comparisons, and Sepolia hash anchoring into one structured workflow.',
    heroPrimary: 'Create Free Account',
    heroSecondary: 'Estimate Stamp Duty',
    lifecycleTitle: 'Five structured steps from invite to move-out',
    steps: [
      { num: '01', title: 'Invite', desc: 'Verify identities with MyKad KYC and link individual or corporate tenants.' },
      { num: '02', title: 'Agreement', desc: 'Generate a Malaysian-law draft, review EN/BM plain-language summaries and red flags.' },
      { num: '03', title: 'Sign & Anchor', desc: 'Capture signed hard-copy proof and anchor the SHA-256 fingerprint on Ethereum Sepolia.' },
      { num: '04', title: 'Deposit & Rent', desc: 'Share bank or private DuitNow QR details, verify transfer slips, and issue PDF receipts.' },
      { num: '05', title: 'Move-Out', desc: 'Compare move-in vs move-out photos, EXIF timestamps, and utility meter deltas.' },
    ],
    capTitle: 'Built for the realities of renting in Malaysia',
    capSub: 'Focused safeguards that reduce disputes without legal clutter.',
    capabilities: [
      {
        title: 'Bilingual AI Agreement Review',
        desc: 'Clauses aligned with Malaysian statutes with plain-language summaries and clause red flags in English and Bahasa Malaysia. MyKad numbers are redacted before leaving the server.',
      },
      {
        title: 'Verifiable On-Chain Integrity',
        desc: 'Every signed agreement computes a SHA-256 fingerprint anchored on Ethereum Sepolia. Landlords and tenants can verify document integrity directly inside the platform.',
      },
      {
        title: 'Private DuitNow & PDF Receipts',
        desc: 'Bank details and DuitNow QR codes are stored as authenticated private assets visible only to linked tenants. Confirmed rent payments produce official downloadable PDF receipts.',
      },
      {
        title: 'Condition Evidence & Meter Logs',
        desc: 'Side-by-side move-in and move-out photo comparisons preserve non-GPS EXIF timestamps, camera metadata, and TNB electricity (kWh) plus water (m³) readings.',
      },
    ],
    calcEyebrow: 'Live interactive tool',
    calcTitle: 'Calculate LHDN stamp duty before you sign',
    calcSub: 'Updated for Finance Act 2024 rates effective 1 January 2025 (Stamp Act 1949 Item 49(a)).',
    rolesTitle: 'Two sides of the lease, one shared record',
    landlordLabel: 'For Landlords',
    landlordItems: [
      'Property & multi-room portfolio management with photo verification',
      'Guided agreement wizard supporting individual and corporate tenancies',
      'Centralized rent & deposit proof approval with one-click PDF receipts',
      'Private bank account & DuitNow QR sharing for linked tenants only',
    ],
    tenantLabel: 'For Tenants',
    tenantItems: [
      'Plain-language EN/BM summaries and risk flags before signing',
      'Structured change-request workflow and downloadable agreement PDF',
      'Direct bank/DuitNow instructions and instant receipt archive for every paid month',
      'Fair deposit settlement backed by move-in vs move-out photo and meter logs',
    ],
    complianceLabel: 'Aligned with Malaysian statutory frameworks',
    statutes: [
      'Contracts Act 1950',
      'Specific Relief Act 1950 s.7(2)',
      'Distress Act 1951',
      'Stamp Act 1949 (Item 49(a))',
      'National Land Code (Act 828)',
      'PDPA 2010',
    ],
    footerTag: 'Digital Tenancy Management for Malaysia',
    footerPrivacy: 'Privacy Policy',
    footerTerms: 'Terms of Service',
    footerNote: 'Informational estimates only — consult LHDN Malaysia or a qualified solicitor for binding legal or tax advice.',
  },
  ms: {
    signIn: 'Log Masuk',
    getStarted: 'Mula Sekarang',
    goDashboard: 'Ke Papan Pemuka',
    navFeatures: 'Ciri-ciri',
    navCalculator: 'Duti Setem',
    navRoles: 'Untuk Anda',
    navVerify: 'Sahkan',
    heroTitle: 'Penyewaan Malaysia, digubal jelas dan dibuktikan di rantaian blok.',
    heroSub:
      'RentalEase Malaysia menyatukan perjanjian berbantukan AI, privasi MyKad patuh PDPA, penjejakan bayaran DuitNow, perbandingan foto keadaan rumah, dan sauh hash Sepolia dalam satu aliran kerja.',
    heroPrimary: 'Daftar Akaun Percuma',
    heroSecondary: 'Anggar Duti Setem',
    lifecycleTitle: 'Lima langkah teratur dari jemputan hingga tamat sewa',
    steps: [
      { num: '01', title: 'Jemputan', desc: 'Sahkan identiti dengan KYC MyKad dan pautkan penyewa individu atau korporat.' },
      { num: '02', title: 'Perjanjian', desc: 'Jana draf undang-undang Malaysia, semak ringkasan bahasa mudah EN/BM dan amaran risiko.' },
      { num: '03', title: 'Tandatangan & Sauh', desc: 'Simpan salinan bertandatangan dan sauhkan cap jari SHA-256 di Ethereum Sepolia.' },
      { num: '04', title: 'Deposit & Sewa', desc: 'Kongsi akaun bank atau DuitNow QR peribadi, sahkan slip bayaran, dan jana resit PDF.' },
      { num: '05', title: 'Keluar Rumah', desc: 'Banding foto masuk dan keluar, cap masa EXIF, serta perbezaan bacaan meter utiliti.' },
    ],
    capTitle: 'Direka untuk realiti sewaan di Malaysia',
    capSub: 'Kawalan praktikal untuk mengurangkan pertikaian tanpa kerumitan undang-undang.',
    capabilities: [
      {
        title: 'Semakan Perjanjian AI Dwibahasa',
        desc: 'Fasal berasaskan undang-undang Malaysia dengan ringkasan bahasa mudah dan amaran risiko dalam Bahasa Inggeris serta Bahasa Malaysia. Nombor MyKad disembunyikan sebelum dihantar ke AI.',
      },
      {
        title: 'Integriti Rantaian Blok Boleh Disahkan',
        desc: 'Setiap perjanjian yang ditandatangani menjana hash SHA-256 yang disauhkan di Ethereum Sepolia untuk semakan ketulenan terus di dalam platform.',
      },
      {
        title: 'DuitNow Peribadi & Resit PDF',
        desc: 'Maklumat bank dan kod DuitNow QR disimpan secara peribadi hanya untuk penyewa yang dipautkan. Bayaran sewa yang disahkan menghasilkan resit PDF rasmi.',
      },
      {
        title: 'Bukti Keadaan & Rekod Meter',
        desc: 'Perbandingan foto masuk dan keluar mengekalkan cap masa EXIF tanpa GPS, model kamera, serta bacaan meter elektrik TNB (kWh) dan air (m³).',
      },
    ],
    calcEyebrow: 'Kalkulator langsung',
    calcTitle: 'Kira duti setem LHDN sebelum menandatangani',
    calcSub: 'Dikemas kini mengikut kadar Akta Kewangan 2024 berkuat kuasa 1 Januari 2025 (Butiran 49(a) Akta Setem 1949).',
    rolesTitle: 'Dua pihak penyewaan, satu rekod bersama',
    landlordLabel: 'Untuk Tuan Rumah',
    landlordItems: [
      'Pengurusan hartanah dan pelbagai bilik dengan pengesahan foto',
      'Wizard perjanjian berpandu untuk penyewaan individu dan korporat',
      'Kelulusan bukti sewa & deposit berpusat bersama resit PDF satu klik',
      'Perkongsian akaun bank & DuitNow QR secara peribadi untuk penyewa anda',
    ],
    tenantLabel: 'Untuk Penyewa',
    tenantItems: [
      'Ringkasan bahasa mudah EN/BM dan amaran risiko sebelum menandatangani',
      'Aliran permintaan pindaan berstruktur dan muat turun PDF perjanjian',
      'Arahan bank/DuitNow terus serta arkib resit rasmi bagi setiap bulan dibayar',
      'Penyelesaian deposit adil disokong perbandingan foto dan bacaan meter',
    ],
    complianceLabel: 'Selaras dengan kerangka perundangan Malaysia',
    statutes: [
      'Akta Kontrak 1950',
      'Akta Relief Spesifik 1950 s.7(2)',
      'Akta Distres 1951',
      'Akta Setem 1949 (Butiran 49(a))',
      'Kanun Tanah Negara (Akta 828)',
      'PDPA 2010',
    ],
    footerTag: 'Pengurusan Penyewaan Digital untuk Malaysia',
    footerPrivacy: 'Dasar Privasi',
    footerTerms: 'Terma Perkhidmatan',
    footerNote: 'Anggaran maklumat sahaja — rujuk LHDN Malaysia atau peguam bertauliah untuk nasihat perundangan atau cukai yang mengikat.',
  },
} as const;

export default function LandingPageClient({
  isAuthenticated,
  initialLang = 'en',
}: Props) {
  const [lang, setLang] = useState<Language>(initialLang);
  const c = COPY[lang];

  return (
    <div className="min-h-screen bg-[#0f172a] text-white">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-[rgba(196,154,60,0.14)] bg-[#0f172a]/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[rgba(196,154,60,0.4)] bg-[#1C2740] font-serif text-base font-bold text-[#E8B84B]">
              R
            </span>
            <span className="font-serif text-lg font-bold tracking-tight text-white">
              RentalEase <span className="text-[#E8B84B]">MY</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm text-white/65">
            <a href="#features" className="hover:text-white transition-colors">
              {c.navFeatures}
            </a>
            <a href="#calculator" className="hover:text-white transition-colors">
              {c.navCalculator}
            </a>
            <a href="#roles" className="hover:text-white transition-colors">
              {c.navRoles}
            </a>
            <Link href="/verify" className="text-[#E8B84B] hover:text-white transition-colors">
              {c.navVerify}
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <div className="inline-flex rounded-lg border border-white/10 bg-[#1C2740] p-0.5 text-xs font-semibold">
              {(['en', 'ms'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    lang === code
                      ? 'bg-[rgba(196,154,60,0.2)] text-[#E8B84B]'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  {code === 'en' ? 'EN' : 'BM'}
                </button>
              ))}
            </div>

            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2 text-xs sm:text-sm font-bold text-[#1C2740] transition-opacity hover:opacity-90"
              >
                {c.goDashboard}
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden sm:inline-block text-sm font-medium text-white/75 hover:text-white transition-colors"
                >
                  {c.signIn}
                </Link>
                <Link
                  href="/register"
                  className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-4 py-2 text-xs sm:text-sm font-bold text-[#1C2740] transition-opacity hover:opacity-90"
                >
                  {c.getStarted}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pt-16 pb-16 sm:pt-24 sm:pb-20">
          <div className="max-w-3xl">
            <h1 className="font-serif text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-6xl">
              {c.heroTitle}
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-white/65 sm:text-lg">
              {c.heroSub}
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              {isAuthenticated ? (
                <Link
                  href="/dashboard"
                  className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-6 py-3 text-sm font-bold text-[#1C2740] transition-opacity hover:opacity-90"
                >
                  {c.goDashboard}
                </Link>
              ) : (
                <Link
                  href="/register"
                  className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-6 py-3 text-sm font-bold text-[#1C2740] transition-opacity hover:opacity-90"
                >
                  {c.heroPrimary}
                </Link>
              )}
              <a
                href="#calculator"
                className="rounded-lg border border-[rgba(196,154,60,0.35)] px-6 py-3 text-sm font-semibold text-[#E8B84B] transition-colors hover:bg-[rgba(196,154,60,0.1)]"
              >
                {c.heroSecondary}
              </a>
            </div>
          </div>

          {/* 5-step tenancy lifecycle strip */}
          <div className="mt-16 border-t border-[rgba(196,154,60,0.2)] pt-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C49A3C] mb-6">
              {c.lifecycleTitle}
            </p>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
              {c.steps.map((step) => (
                <div key={step.num} className="border-l border-[rgba(196,154,60,0.25)] pl-4">
                  <span className="font-mono text-xs font-semibold text-[#E8B84B]">
                    {step.num}
                  </span>
                  <h2 className="mt-1 text-sm font-semibold text-white">
                    {step.title}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-white/55">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Core capabilities */}
        <section id="features" className="border-t border-white/8 bg-[#111b30]/60 scroll-mt-20">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
            <div className="max-w-2xl mb-12">
              <h2 className="font-serif text-3xl font-bold text-white sm:text-4xl">
                {c.capTitle}
              </h2>
              <p className="mt-3 text-sm text-white/60 sm:text-base">{c.capSub}</p>
            </div>

            <div className="grid gap-x-10 gap-y-10 md:grid-cols-2">
              {c.capabilities.map((item) => (
                <div
                  key={item.title}
                  className="border-t border-[rgba(196,154,60,0.22)] pt-5"
                >
                  <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-white/60">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Interactive LHDN Stamp Duty Calculator */}
        <section id="calculator" className="border-t border-white/8 scroll-mt-20">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C49A3C]">
                  {c.calcEyebrow}
                </p>
                <h2 className="mt-2 font-serif text-3xl font-bold text-white sm:text-4xl leading-tight">
                  {c.calcTitle}
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-white/60 sm:text-base">
                  {c.calcSub}
                </p>
                <ul className="mt-6 space-y-2.5 text-sm text-white/65">
                  <li className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E8B84B]" />
                    <span>≤ 1 year: RM 1 per RM 250 of annual rent</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E8B84B]" />
                    <span>&gt; 1 to 3 years: RM 3 per RM 250 of annual rent</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E8B84B]" />
                    <span>&gt; 3 to 5 years: RM 5 per RM 250 of annual rent</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E8B84B]" />
                    <span>&gt; 5 years: RM 7 per RM 250 · min RM 10 (s.36CB)</span>
                  </li>
                </ul>
              </div>

              <StampDutyCalculator lang={lang} />
            </div>
          </div>
        </section>

        {/* Landlord vs Tenant */}
        <section id="roles" className="border-t border-white/8 bg-[#111b30]/60 scroll-mt-20">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
            <h2 className="font-serif text-3xl font-bold text-white sm:text-4xl mb-10">
              {c.rolesTitle}
            </h2>
            <div className="grid gap-8 md:grid-cols-2">
              <div className="rounded-2xl border border-[rgba(196,154,60,0.2)] bg-[#1C2740] p-7">
                <h3 className="font-serif text-2xl font-bold text-[#E8B84B]">
                  {c.landlordLabel}
                </h3>
                <ul className="mt-5 space-y-3 text-sm text-white/75 leading-relaxed">
                  {c.landlordItems.map((line) => (
                    <li key={line} className="flex items-start gap-3">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C49A3C]" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-[rgba(196,154,60,0.2)] bg-[#1C2740] p-7">
                <h3 className="font-serif text-2xl font-bold text-[#E8B84B]">
                  {c.tenantLabel}
                </h3>
                <ul className="mt-5 space-y-3 text-sm text-white/75 leading-relaxed">
                  {c.tenantItems.map((line) => (
                    <li key={line} className="flex items-start gap-3">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C49A3C]" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Compliance strip */}
        <section className="border-t border-white/8">
          <div className="mx-auto max-w-6xl px-6 py-10">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/40 mb-4">
              {c.complianceLabel}
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-white/65">
              {c.statutes.map((statute) => (
                <span key={statute}>{statute}</span>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[rgba(196,154,60,0.14)] bg-[#0b1120]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-serif text-base font-bold text-white">
              RentalEase <span className="text-[#E8B84B]">Malaysia</span>
            </p>
            <p className="text-xs text-white/45 mt-0.5">
              {c.footerTag} ·{' '}
              <Link href="/verify" className="text-[#E8B84B] hover:underline">
                {c.navVerify}
              </Link>{' '}
              ·{' '}
              <Link href="/privacy" className="hover:text-[#E8B84B] transition-colors">
                {c.footerPrivacy}
              </Link>{' '}
              ·{' '}
              <Link href="/terms" className="hover:text-[#E8B84B] transition-colors">
                {c.footerTerms}
              </Link>
            </p>
          </div>
          <p className="max-w-md text-[11px] text-white/40 sm:text-right leading-relaxed">
            {c.footerNote}
          </p>
        </div>
      </footer>
    </div>
  );
}
