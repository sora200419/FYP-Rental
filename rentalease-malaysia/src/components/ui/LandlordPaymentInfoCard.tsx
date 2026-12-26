'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/components/providers/LanguageProvider';
import { useToast } from '@/components/ui/ToastProvider';

interface Props {
  landlordName: string;
  bankName: string | null;
  bankAccountNo: string | null;
  bankAccountHolder: string | null;
  qrHref: string | null;
}

export default function LandlordPaymentInfoCard({
  landlordName,
  bankName,
  bankAccountNo,
  bankAccountHolder,
  qrHref,
}: Props) {
  const { t } = useT();
  const toast = useToast();
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const hasBank = Boolean(bankName || bankAccountNo || bankAccountHolder);
  if (!hasBank && !qrHref) return null;

  const handleCopyAccount = async () => {
    if (!bankAccountNo) return;
    try {
      await navigator.clipboard.writeText(bankAccountNo);
      toast.success(t('payout_copied'));
    } catch {
      toast.error('Could not copy automatically. Please select and copy manually.');
    }
  };

  return (
    <div className="rounded-xl border border-[rgba(196,154,60,0.2)] bg-[#1C2740] p-5">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-3 min-w-0 flex-1">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#C49A3C]">
              {t('payout_card_title')}
            </p>
            <p className="text-xs text-white/45 mt-0.5">{landlordName}</p>
          </div>

          {hasBank && (
            <dl className="grid gap-3 sm:grid-cols-2 text-sm">
              {bankName && (
                <div>
                  <dt className="text-xs text-white/40">{t('payout_bank_label')}</dt>
                  <dd className="font-medium text-white mt-0.5">{bankName}</dd>
                </div>
              )}
              {bankAccountHolder && (
                <div>
                  <dt className="text-xs text-white/40">{t('payout_holder_label')}</dt>
                  <dd className="font-medium text-white mt-0.5">{bankAccountHolder}</dd>
                </div>
              )}
              {bankAccountNo && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-white/40">{t('payout_account_label')}</dt>
                  <dd className="mt-1 flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-base font-semibold tracking-wide text-[#E8B84B]">
                      {bankAccountNo}
                    </span>
                    <button
                      type="button"
                      onClick={() => { void handleCopyAccount(); }}
                      className="rounded-md border border-[rgba(196,154,60,0.3)] bg-[rgba(196,154,60,0.1)] px-2.5 py-1 text-[11px] font-semibold text-[#E8B84B] transition-colors hover:bg-[rgba(196,154,60,0.2)]"
                    >
                      {t('payout_copy_btn')}
                    </button>
                  </dd>
                </div>
              )}
            </dl>
          )}
        </div>

        {qrHref && (
          <div className="shrink-0 text-center">
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="group rounded-xl border border-[rgba(196,154,60,0.3)] bg-white p-2 transition-transform hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-[#C49A3C]"
              aria-label="Enlarge DuitNow QR code"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrHref}
                alt={`DuitNow QR for ${landlordName}`}
                className="h-28 w-28 object-contain"
              />
            </button>
            <p className="mt-1.5 text-[11px] text-white/45">{t('payout_qr_enlarge')}</p>
          </div>
        )}
      </div>

      {lightboxOpen && qrHref && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`DuitNow QR for ${landlordName}`}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/85 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[rgba(196,154,60,0.3)] bg-[#0f172a] p-5 text-center shadow-2xl"
          >
            <p className="text-sm font-semibold text-white">{t('duitnow_qr_title')}</p>
            <p className="text-xs text-white/50 mt-0.5">{bankAccountHolder || landlordName}</p>
            <div className="mx-auto mt-4 inline-block rounded-xl bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrHref}
                alt={`DuitNow QR for ${landlordName}`}
                className="h-64 w-64 object-contain"
              />
            </div>
            {bankName && bankAccountNo && (
              <p className="mt-3 text-xs text-white/60">
                {bankName} · <span className="font-mono text-[#E8B84B]">{bankAccountNo}</span>
              </p>
            )}
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="mt-4 w-full rounded-lg border border-white/15 py-2 text-xs font-semibold text-white/80 hover:bg-white/5"
            >
              {t('payout_qr_close')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
