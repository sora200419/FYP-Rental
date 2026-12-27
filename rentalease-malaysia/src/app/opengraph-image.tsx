import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'RentalEase Malaysia — Digital Tenancy Agreements & On-Chain Verification';

const PILLS = [
  'AI Bilingual Agreements',
  'LHDN Stamp Duty',
  'Private DuitNow & Receipts',
  'Sepolia Hash Proof',
];

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #0f172a 0%, #1C2740 100%)',
          padding: 64,
          border: '6px solid #C49A3C',
          color: '#ffffff',
        }}
      >
        {/* Brand Row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 12,
              background: '#0f172a',
              border: '2px solid #E8B84B',
              color: '#E8B84B',
              fontSize: 32,
              fontWeight: 700,
              fontFamily: 'serif',
            }}
          >
            R
          </div>
          <div style={{ display: 'flex', fontSize: 32, fontWeight: 700, fontFamily: 'serif' }}>
            <span>RentalEase </span>
            <span style={{ color: '#E8B84B', marginLeft: 8 }}>Malaysia</span>
          </div>
        </div>

        {/* Main Headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 960 }}>
          <div
            style={{
              fontSize: 60,
              fontWeight: 700,
              lineHeight: 1.12,
              fontFamily: 'serif',
              color: '#ffffff',
            }}
          >
            Malaysian tenancies, drafted clearly and proven on-chain.
          </div>
          <div style={{ fontSize: 24, color: '#cbd5e1', lineHeight: 1.4 }}>
            PDPA-safe MyKad redaction, e-Duti Setem tracking, photo &amp; meter evidence, and
            independent SHA-256 verification.
          </div>
        </div>

        {/* Feature Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
          {PILLS.map((label) => (
            <div
              key={label}
              style={{
                display: 'flex',
                padding: '10px 20px',
                borderRadius: 999,
                border: '1px solid rgba(232,184,75,0.5)',
                background: 'rgba(196,154,60,0.14)',
                color: '#E8B84B',
                fontSize: 18,
                fontWeight: 600,
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
