'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MALAYSIAN_BANKS } from '@/lib/malaysiaBanks';
import { useT } from '@/components/providers/LanguageProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { safeParseJson } from '@/lib/safeJson';

interface Props {
  initialBankName: string | null;
  initialBankAccountNo: string | null;
  initialBankAccountHolder: string | null;
  initialQrHref: string | null;
}

const OTHER_BANK = '__OTHER__';

function isKnownBank(name: string | null): boolean {
  if (!name) return false;
  return (MALAYSIAN_BANKS as readonly string[]).includes(name);
}

export default function LandlordPaymentDetailsForm({
  initialBankName,
  initialBankAccountNo,
  initialBankAccountHolder,
  initialQrHref,
}: Props) {
  const { t } = useT();
  const toast = useToast();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialSelection = !initialBankName
    ? ''
    : isKnownBank(initialBankName)
      ? initialBankName
      : OTHER_BANK;

  const [selectedBank, setSelectedBank] = useState(initialSelection);
  const [customBankName, setCustomBankName] = useState(
    initialBankName && !isKnownBank(initialBankName) ? initialBankName : '',
  );
  const [accountHolder, setAccountHolder] = useState(initialBankAccountHolder ?? '');
  const [accountNo, setAccountNo] = useState(initialBankAccountNo ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [qrHref, setQrHref] = useState<string | null>(initialQrHref);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [removingQr, setRemovingQr] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const bankNameValue =
      selectedBank === OTHER_BANK ? customBankName.trim() : selectedBank.trim();

    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bankName: bankNameValue || null,
          bankAccountHolder: accountHolder.trim() || null,
          bankAccountNo: accountNo.trim() || null,
        }),
      });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        const msg = data?.error ?? 'Failed to save payout details.';
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(t('bank_saved'));
      router.refresh();
    } catch {
      const msg = 'Network error. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingQr(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/profile/duitnow-qr', {
        method: 'POST',
        body: formData,
      });
      const data = await safeParseJson<{ ok?: boolean; qrUrl?: string; error?: string }>(res);
      if (!res.ok || !data?.qrUrl) {
        const msg = data?.error ?? 'Failed to upload DuitNow QR.';
        setError(msg);
        toast.error(msg);
        return;
      }
      setQrHref(data.qrUrl);
      toast.success(t('duitnow_qr_uploaded'));
      router.refresh();
    } catch {
      const msg = 'Network error while uploading DuitNow QR.';
      setError(msg);
      toast.error(msg);
    } finally {
      setUploadingQr(false);
    }
  };

  const handleRemoveQr = async () => {
    setRemovingQr(true);
    setError(null);
    try {
      const res = await fetch('/api/profile/duitnow-qr', { method: 'DELETE' });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        const msg = data?.error ?? 'Failed to remove DuitNow QR.';
        setError(msg);
        toast.error(msg);
        return;
      }
      setQrHref(null);
      setConfirmRemoveOpen(false);
      toast.success(t('duitnow_qr_removed'));
      router.refresh();
    } catch {
      const msg = 'Network error while removing DuitNow QR.';
      setError(msg);
      toast.error(msg);
    } finally {
      setRemovingQr(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xs font-semibold text-white/40 uppercase tracking-wider">
          {t('bank_section_title')}
        </h2>
        <p className="text-sm text-white/50 mt-1.5">
          {t('bank_section_desc')}
        </p>
      </div>

      <form onSubmit={(e) => { void handleSaveDetails(e); }} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="bank-select" className="block text-xs font-medium text-white/60 mb-1.5">
              {t('bank_name_label')}
            </label>
            <select
              id="bank-select"
              value={selectedBank}
              onChange={(e) => setSelectedBank(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3.5 py-2.5 text-sm text-white focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
            >
              <option value="">{t('bank_name_placeholder')}</option>
              {MALAYSIAN_BANKS.map((bank) => (
                <option key={bank} value={bank}>
                  {bank}
                </option>
              ))}
              <option value={OTHER_BANK}>{t('bank_other_option')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="bank-account-no" className="block text-xs font-medium text-white/60 mb-1.5">
              {t('bank_account_no_label')}
            </label>
            <input
              id="bank-account-no"
              type="text"
              value={accountNo}
              onChange={(e) => setAccountNo(e.target.value)}
              placeholder={t('bank_account_no_placeholder')}
              maxLength={25}
              className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3.5 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
            />
          </div>
        </div>

        {selectedBank === OTHER_BANK && (
          <div>
            <label htmlFor="bank-custom-name" className="block text-xs font-medium text-white/60 mb-1.5">
              {t('bank_custom_label')}
            </label>
            <input
              id="bank-custom-name"
              type="text"
              value={customBankName}
              onChange={(e) => setCustomBankName(e.target.value)}
              maxLength={80}
              className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3.5 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label htmlFor="bank-holder-name" className="block text-xs font-medium text-white/60 mb-1.5">
            {t('bank_holder_label')}
          </label>
          <input
            id="bank-holder-name"
            type="text"
            value={accountHolder}
            onChange={(e) => setAccountHolder(e.target.value)}
            placeholder={t('bank_holder_placeholder')}
            maxLength={120}
            className="w-full rounded-lg border border-white/10 bg-[#0f172a] px-3.5 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-[rgba(196,154,60,0.6)] focus:outline-none"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.08)] px-4 py-3 text-sm text-[#fca5a5]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-5 py-2.5 text-sm font-semibold text-[#1C2740] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? t('bank_saving') : t('bank_save_btn')}
        </button>
      </form>

      <div className="border-t border-[rgba(196,154,60,0.12)] pt-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">{t('duitnow_qr_title')}</h3>
            <p className="text-xs text-white/45 mt-1 max-w-sm">{t('duitnow_qr_hint')}</p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => { void handleQrFileChange(e); }}
              className="sr-only"
            />
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={uploadingQr}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-[rgba(196,154,60,0.35)] bg-[rgba(196,154,60,0.1)] px-4 py-2 text-xs font-semibold text-[#E8B84B] transition-colors hover:bg-[rgba(196,154,60,0.18)] disabled:opacity-50"
              >
                {uploadingQr ? 'Uploading…' : qrHref ? t('duitnow_qr_replace') : t('duitnow_qr_upload')}
              </button>
              {qrHref && (
                <button
                  type="button"
                  disabled={removingQr}
                  onClick={() => setConfirmRemoveOpen(true)}
                  className="rounded-lg border border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.08)] px-4 py-2 text-xs font-semibold text-[#fca5a5] transition-colors hover:bg-[rgba(248,113,113,0.15)] disabled:opacity-50"
                >
                  {t('duitnow_qr_remove')}
                </button>
              )}
            </div>
          </div>

          {qrHref && (
            <div className="shrink-0 rounded-xl border border-[rgba(196,154,60,0.2)] bg-white p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrHref}
                alt="DuitNow QR code"
                className="h-32 w-32 object-contain"
              />
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmRemoveOpen}
        title={t('duitnow_qr_remove_title')}
        description={t('duitnow_qr_remove_desc')}
        confirmLabel={t('duitnow_qr_remove')}
        cancelLabel={t('common_cancel')}
        tone="danger"
        busy={removingQr}
        onConfirm={() => { void handleRemoveQr(); }}
        onCancel={() => setConfirmRemoveOpen(false)}
      />
    </div>
  );
}
