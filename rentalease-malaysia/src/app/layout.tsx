import type { Metadata } from 'next';
import './globals.css';
import AuthSessionProvider from '@/components/providers/SessionProvider';
import { ToastProvider } from '@/components/ui/ToastProvider';

function resolveMetadataBase(): URL {
  const raw = process.env.NEXTAUTH_URL?.trim() || 'https://fyp-rental.vercel.app';
  try {
    return new URL(raw);
  } catch {
    return new URL('https://fyp-rental.vercel.app');
  }
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: 'RentalEase Malaysia — Digital Tenancy Agreements & Property Management',
    template: '%s | RentalEase Malaysia',
  },
  description:
    'AI-assisted residential tenancy agreements, Sepolia blockchain integrity verification, DuitNow rent tracking, PDF receipts, and move-in/out condition evidence tailored for Malaysia.',
  openGraph: {
    title: 'RentalEase Malaysia',
    description:
      'Digital tenancy agreements, LHDN stamp duty calculator, DuitNow rent receipts, and tamper-evident condition reports for Malaysian landlords and tenants.',
    locale: 'en_MY',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RentalEase Malaysia',
    description:
      'AI-assisted tenancy agreements, LHDN e-Duti Setem tracking, private DuitNow receipts, and on-chain verification for Malaysia.',
  },
};

// The admin account is created at build time by scripts/bootstrap-admin.ts,
// not here — the root layout runs on every request.
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <AuthSessionProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthSessionProvider>
      </body>
    </html>
  );
}
