'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Language } from '@/lib/i18n';
import { safeParseJson } from '@/lib/safeJson';

interface PublicVerifyResponse {
  found: boolean;
  queryType: 'txHash' | 'sha256';
  recordType: string | null;
  label: string | null;
  referenceCode: string | null;
  payloadHash: string | null;
  anchorStatus: string | null;
  recordedAt: string | null;
  chain: {
    status: 'VERIFIED' | 'MISMATCH' | 'PENDING' | 'NOT_FOUND' | 'UNCONFIGURED' | 'ERROR';
    txHash: string;
    etherscanUrl: string;
    blockNumber: number | null;
    blockTimestamp: string | null;
    onChainHash: string | null;
    onChainRecordType?: string | null;
    signerMatchesPlatform: boolean | null;
    message: string;
  } | null;
  error?: string;
}

interface Props {
  isAuthenticated: boolean;
  initialLang?: Language;
  initialQuery?: string;
}

const COPY = {
  en: {
    home: 'Home',
    signIn: 'Sign In',
    dashboard: 'Go to Dashboard',
    eyebrow: 'Independent Public Verification',
    title: 'Verify any RentalEase document without uploading it',
    subtitle:
      'Compute a SHA-256 fingerprint locally inside your browser, or look up a Sepolia transaction hash. Your file never leaves your device — PDPA 2010 protected by design.',
    tabFile: 'Verify Local File (Zero Upload)',
    tabLookup: 'SHA-256 / Sepolia Tx Lookup',
    dropTitle: 'Drop a PDF, image, or signed scan here',
    dropSub: 'or click to select a file from your device',
    hashing: 'Computing SHA-256 locally in your browser…',
    localHashLabel: 'Local SHA-256 Fingerprint',
    inputLabel: 'SHA-256 Hash or Ethereum Sepolia Transaction Hash (0x...)',
    inputPlaceholder: 'e.g. 0x... or 64-character hex SHA-256 digest',
    verifyBtn: 'Verify Record',
    verifying: 'Checking on-chain…',
    privacyNote:
      'Zero-upload guarantee: SHA-256 hashing runs via Web Crypto API strictly inside your browser memory. Only the 64-character hex fingerprint is sent to check Ethereum Sepolia. No names, MyKad numbers, addresses, or rent figures are ever returned.',
    foundVerified: 'Verified Authentic & Unmodified',
    foundPending: 'Record Found — On-Chain Confirmation Pending',
    foundMismatch: 'Integrity Mismatch Detected',
    foundDbOnly: 'Record Found — Not Anchored On-Chain Yet',
    notFoundTitle: 'No Matching Proof Found',
    notFoundDesc:
      'No RentalEase record or valid Sepolia anchoring payload matched this fingerprint. Confirm you selected the exact original file without re-saving or compressing it.',
    refLabel: 'Reference Code',
    typeLabel: 'Record Type',
    statusLabel: 'Anchor Status',
    hashLabel: 'SHA-256 Payload Hash',
    txLabel: 'Sepolia Transaction',
    blockLabel: 'Block & Timestamp (MYT)',
    walletLabel: 'Anchoring Wallet Check',
    walletOk: 'Matches platform anchoring wallet',
    walletBad: 'Does NOT match platform anchoring wallet',
    walletUnknown: 'Not verified (wallet key unset)',
    etherscan: 'Inspect on Sepolia Etherscan →',
    legalNote:
      'Proof-of-existence records use the Ethereum Sepolia public testnet as an integrity aid alongside the Evidence Act 1950 (s.90A) and PDPA 2010. Official stamping is performed via LHDN MyTax e-Duti Setem.',
  },
  ms: {
    home: 'Utama',
    signIn: 'Log Masuk',
    dashboard: 'Ke Papan Pemuka',
    eyebrow: 'Pengesahan Awam Bebas',
    title: 'Sahkan sebarang dokumen RentalEase tanpa memuat naiknya',
    subtitle:
      'Kira cap jari SHA-256 secara tempatan dalam pelayar anda, atau semak hash transaksi Sepolia. Fail anda tidak pernah meninggalkan peranti anda — dilindungi PDPA 2010.',
    tabFile: 'Sahkan Fail Tempatan (Tanpa Muat Naik)',
    tabLookup: 'Semakan SHA-256 / Tx Sepolia',
    dropTitle: 'Lepaskan PDF, imej, atau imbasan bertandatangan di sini',
    dropSub: 'atau klik untuk memilih fail daripada peranti anda',
    hashing: 'Mengira SHA-256 secara tempatan dalam pelayar…',
    localHashLabel: 'Cap Jari SHA-256 Tempatan',
    inputLabel: 'Hash SHA-256 atau Hash Transaksi Ethereum Sepolia (0x...)',
    inputPlaceholder: 'cth. 0x... atau digest SHA-256 64 aksara heksadesimal',
    verifyBtn: 'Sahkan Rekod',
    verifying: 'Menyemak di rantaian…',
    privacyNote:
      'Jaminan tanpa muat naik: pengiraan SHA-256 berjalan melalui Web Crypto API sepenuhnya dalam memori pelayar anda. Hanya cap jari 64 aksara dihantar untuk menyemak Ethereum Sepolia. Tiada nama, nombor MyKad, alamat, atau jumlah sewa dipaparkan.',
    foundVerified: 'Disahkan Tulen & Tidak Diubah',
    foundPending: 'Rekod Ditemui — Menunggu Pengesahan Blok',
    foundMismatch: 'Ketidakpadanan Integriti Dikesan',
    foundDbOnly: 'Rekod Ditemui — Belum Disauhkan di Rantaian',
    notFoundTitle: 'Tiada Bukti Sepadan Ditemui',
    notFoundDesc:
      'Tiada rekod RentalEase atau muatan Sepolia sah sepadan dengan cap jari ini. Pastikan anda memilih fail asal yang tepat tanpa menyimpan semula atau memampatkannya.',
    refLabel: 'Kod Rujukan',
    typeLabel: 'Jenis Rekod',
    statusLabel: 'Status Sauh',
    hashLabel: 'Hash Muatan SHA-256',
    txLabel: 'Transaksi Sepolia',
    blockLabel: 'Blok & Masa (MYT)',
    walletLabel: 'Semakan Dompet Sauh',
    walletOk: 'Sepadan dengan dompet sauh platform',
    walletBad: 'TIDAK sepadan dengan dompet sauh platform',
    walletUnknown: 'Tidak disahkan (kunci dompet tidak ditetapkan)',
    etherscan: 'Lihat di Sepolia Etherscan →',
    legalNote:
      'Rekod bukti kewujudan menggunakan rangkaian ujian awam Ethereum Sepolia sebagai sokongan integriti bersama Akta Keterangan 1950 (s.90A) dan PDPA 2010. Penyeteaman rasmi dilakukan melalui LHDN MyTax e-Duti Setem.',
  },
} as const;

async function computeFileSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await window.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function PublicVerifyClient({
  isAuthenticated,
  initialLang = 'en',
  initialQuery = '',
}: Props) {
  const [lang, setLang] = useState<Language>(initialLang);
  const [mode, setMode] = useState<'file' | 'lookup'>(initialQuery ? 'lookup' : 'file');
  const [query, setQuery] = useState(initialQuery);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [localHash, setLocalHash] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hashing, setHashing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicVerifyResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const autoRanRef = useRef(false);

  const c = COPY[lang];

  const runVerification = useCallback(async (inputQuery: string) => {
    const trimmed = inputQuery.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/verify/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
        cache: 'no-store',
      });
      const data = await safeParseJson<PublicVerifyResponse>(res);
      if (!res.ok) {
        setError(data?.error ?? 'Verification request failed.');
        return;
      }
      if (data) setResult(data);
    } catch {
      setError('Network error while contacting the verification service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialQuery.trim() && !autoRanRef.current) {
      autoRanRef.current = true;
      void runVerification(initialQuery);
    }
  }, [initialQuery, runVerification]);

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setSelectedFileName(file.name);
    setError(null);
    setResult(null);
    setHashing(true);
    try {
      const hex = await computeFileSha256Hex(file);
      setLocalHash(hex);
      setQuery(hex);
      await runVerification(hex);
    } catch {
      setError('Could not compute SHA-256 hash in this browser.');
    } finally {
      setHashing(false);
    }
  };

  let badgeClass = 'border-white/15 bg-white/5 text-white/75';
  let badgeTitle: string = c.notFoundTitle;
  if (result?.found) {
    if (result.chain?.status === 'VERIFIED') {
      badgeClass = 'border-[rgba(74,222,128,0.4)] bg-[rgba(74,222,128,0.08)] text-[#86efac]';
      badgeTitle = c.foundVerified;
    } else if (result.chain?.status === 'MISMATCH') {
      badgeClass = 'border-[rgba(248,113,113,0.4)] bg-[rgba(248,113,113,0.1)] text-[#fca5a5]';
      badgeTitle = c.foundMismatch;
    } else if (result.chain?.status === 'PENDING') {
      badgeClass = 'border-[rgba(251,191,36,0.4)] bg-[rgba(251,191,36,0.08)] text-[#fde68a]';
      badgeTitle = c.foundPending;
    } else {
      badgeClass = 'border-[rgba(196,154,60,0.35)] bg-[rgba(196,154,60,0.08)] text-[#E8B84B]';
      badgeTitle = c.foundDbOnly;
    }
  } else if (result && !result.found) {
    badgeClass = 'border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.06)] text-[#fca5a5]';
    badgeTitle = c.notFoundTitle;
  }

  return (
    <div className="min-h-screen bg-[#0f172a] text-white flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-[rgba(196,154,60,0.14)] bg-[#0f172a]/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[rgba(196,154,60,0.4)] bg-[#1C2740] font-serif text-base font-bold text-[#E8B84B]">
              R
            </span>
            <span className="font-serif text-lg font-bold tracking-tight text-white">
              RentalEase <span className="text-[#E8B84B]">MY</span>
            </span>
          </Link>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/"
              className="hidden sm:inline-block text-xs font-medium text-white/65 hover:text-[#E8B84B] transition-colors"
            >
              {c.home}
            </Link>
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
            <Link
              href={isAuthenticated ? '/dashboard' : '/login'}
              className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-3.5 py-2 text-xs font-bold text-[#1C2740] transition-opacity hover:opacity-90"
            >
              {isAuthenticated ? c.dashboard : c.signIn}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <div className="text-center mb-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E8B84B]">
            {c.eyebrow}
          </p>
          <h1 className="mt-3 font-serif text-3xl sm:text-4xl font-bold text-white leading-tight">
            {c.title}
          </h1>
          <p className="mt-3 text-sm text-white/65 leading-relaxed max-w-2xl mx-auto">
            {c.subtitle}
          </p>
        </div>

        {/* Main Card */}
        <div className="rounded-2xl border border-[rgba(196,154,60,0.25)] bg-[#1C2740] p-6 sm:p-8 shadow-2xl">
          {/* Mode Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#0f172a]/70 p-1 mb-6">
            <button
              type="button"
              onClick={() => setMode('file')}
              className={`rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
                mode === 'file'
                  ? 'bg-[rgba(196,154,60,0.2)] text-[#E8B84B]'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              {c.tabFile}
            </button>
            <button
              type="button"
              onClick={() => setMode('lookup')}
              className={`rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
                mode === 'lookup'
                  ? 'bg-[rgba(196,154,60,0.2)] text-[#E8B84B]'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              {c.tabLookup}
            </button>
          </div>

          {mode === 'file' ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  void handleFileSelected(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                className={`w-full rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
                  dragging
                    ? 'border-[#E8B84B] bg-[rgba(196,154,60,0.1)]'
                    : 'border-[rgba(196,154,60,0.3)] bg-[#0f172a]/50 hover:border-[#E8B84B]/70'
                }`}
              >
                <svg
                  className="mx-auto h-9 w-9 text-[#E8B84B]/90"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.6}
                    d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                  />
                </svg>
                <p className="mt-3 text-sm font-semibold text-white">
                  {hashing ? c.hashing : c.dropTitle}
                </p>
                <p className="mt-1 text-xs text-white/45">{c.dropSub}</p>
                {selectedFileName && (
                  <p className="mt-3 text-xs text-[#E8B84B] font-medium truncate">
                    {selectedFileName}
                  </p>
                )}
              </button>

              {localHash && (
                <div className="mt-4 rounded-lg border border-white/10 bg-[#0f172a]/60 px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    {c.localHashLabel}
                  </p>
                  <p className="mt-1 font-mono text-xs text-white/85 break-all">{localHash}</p>
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runVerification(query);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-white/50 mb-2">
                  {c.inputLabel}
                </label>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={c.inputPlaceholder}
                  className="w-full rounded-lg border border-white/15 bg-[#0f172a] px-4 py-3 font-mono text-xs text-white placeholder:text-white/25 focus:border-[#E8B84B] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="w-full sm:w-auto rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-6 py-2.5 text-sm font-bold text-[#1C2740] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {loading ? c.verifying : c.verifyBtn}
              </button>
            </form>
          )}

          <p className="mt-5 text-[11px] text-white/45 leading-relaxed">{c.privacyNote}</p>

          {error && (
            <div className="mt-6 rounded-xl border border-[rgba(248,113,113,0.35)] bg-[rgba(248,113,113,0.08)] px-4 py-3 text-xs text-[#fca5a5]">
              {error}
            </div>
          )}

          {loading && !error && (
            <div className="mt-6 rounded-xl border border-white/10 bg-[#0f172a]/60 px-4 py-4 text-xs text-white/60">
              {c.verifying}
            </div>
          )}

          {result && !loading && (
            <div className={`mt-6 rounded-xl border p-5 space-y-3 text-xs ${badgeClass}`}>
              <p className="text-sm font-bold">{badgeTitle}</p>
              {!result.found ? (
                <p className="opacity-90 leading-relaxed">{c.notFoundDesc}</p>
              ) : (
                <>
                  {result.chain?.message && (
                    <p className="opacity-90 leading-relaxed">{result.chain.message}</p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10 text-[11px]">
                    {result.referenceCode && (
                      <div>
                        <p className="text-white/45 uppercase tracking-wider text-[10px]">
                          {c.refLabel}
                        </p>
                        <p className="font-mono text-white mt-0.5">{result.referenceCode}</p>
                      </div>
                    )}
                    {(result.label || result.recordType) && (
                      <div>
                        <p className="text-white/45 uppercase tracking-wider text-[10px]">
                          {c.typeLabel}
                        </p>
                        <p className="text-white mt-0.5">
                          {result.label ?? result.recordType}
                        </p>
                      </div>
                    )}
                    {result.anchorStatus && (
                      <div>
                        <p className="text-white/45 uppercase tracking-wider text-[10px]">
                          {c.statusLabel}
                        </p>
                        <p className="text-white mt-0.5">{result.anchorStatus}</p>
                      </div>
                    )}
                    {result.chain && (
                      <div>
                        <p className="text-white/45 uppercase tracking-wider text-[10px]">
                          {c.walletLabel}
                        </p>
                        <p className="text-white mt-0.5">
                          {result.chain.signerMatchesPlatform === true
                            ? c.walletOk
                            : result.chain.signerMatchesPlatform === false
                              ? c.walletBad
                              : c.walletUnknown}
                        </p>
                      </div>
                    )}
                    {result.payloadHash && (
                      <div className="sm:col-span-2">
                        <p className="text-white/45 uppercase tracking-wider text-[10px]">
                          {c.hashLabel}
                        </p>
                        <p className="font-mono text-white/90 break-all mt-0.5">
                          {result.payloadHash}
                        </p>
                      </div>
                    )}
                    {result.chain?.txHash && (
                      <div className="sm:col-span-2">
                        <p className="text-white/45 uppercase tracking-wider text-[10px]">
                          {c.txLabel}
                        </p>
                        <p className="font-mono text-white/90 break-all mt-0.5">
                          {result.chain.txHash}
                        </p>
                      </div>
                    )}
                    {result.chain?.blockNumber !== null &&
                      result.chain?.blockNumber !== undefined && (
                        <div className="sm:col-span-2">
                          <p className="text-white/45 uppercase tracking-wider text-[10px]">
                            {c.blockLabel}
                          </p>
                          <p className="text-white mt-0.5">
                            #{result.chain.blockNumber.toLocaleString('en-MY')}
                            {result.chain.blockTimestamp
                              ? ` · ${new Date(result.chain.blockTimestamp).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })}`
                              : ''}
                          </p>
                        </div>
                      )}
                  </div>
                  {result.chain?.etherscanUrl && (
                    <div className="pt-1">
                      <a
                        href={result.chain.etherscanUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block font-semibold underline hover:opacity-80"
                      >
                        {c.etherscan}
                      </a>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="border-t border-[rgba(196,154,60,0.14)] bg-[#0b1120]">
        <div className="mx-auto max-w-5xl px-6 py-6 text-center text-[11px] text-white/40 leading-relaxed">
          {c.legalNote}
        </div>
      </footer>
    </div>
  );
}
