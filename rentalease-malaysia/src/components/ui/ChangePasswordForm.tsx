'use client';

import { useState } from 'react';
import { signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { PasswordInput } from './PasswordInput';
import { useToast } from './ToastProvider';
import { useT } from '@/components/providers/LanguageProvider';
import { PASSWORD_MIN_LENGTH } from '@/lib/passwordPolicy';
import { safeParseJson } from '@/lib/safeJson';

export default function ChangePasswordForm() {
  const { t } = useT();
  const toast = useToast();
  const router = useRouter();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      const msg = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
      setError(msg);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/profile/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await safeParseJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) {
        const msg = data?.error ?? 'Could not update password.';
        setError(msg);
        toast.error(msg);
        return;
      }

      toast.success(t('password_change_success'));
      await signOut({ redirect: false });
      router.push('/login?passwordChanged=true');
    } catch {
      const msg = 'Network error. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => { void handleSubmit(e); }}
      className="space-y-4"
    >
      <div>
        <h2 className="text-xs font-semibold text-white/30 uppercase tracking-wider">
          {t('password_change_title')}
        </h2>
        <p className="text-xs text-white/45 mt-1">{t('password_change_desc')}</p>
      </div>

      <PasswordInput
        label={t('password_change_current')}
        placeholder="••••••••••••"
        registration={{
          value: currentPassword,
          onChange: (e) => setCurrentPassword(e.target.value),
          autoComplete: 'current-password',
          required: true,
        }}
      />

      <PasswordInput
        label={t('password_change_new')}
        placeholder={`Min. ${PASSWORD_MIN_LENGTH} characters`}
        registration={{
          value: newPassword,
          onChange: (e) => setNewPassword(e.target.value),
          autoComplete: 'new-password',
          required: true,
        }}
      />

      <PasswordInput
        label={t('password_change_confirm')}
        placeholder={`Min. ${PASSWORD_MIN_LENGTH} characters`}
        registration={{
          value: confirmPassword,
          onChange: (e) => setConfirmPassword(e.target.value),
          autoComplete: 'new-password',
          required: true,
        }}
      />

      {error && (
        <div className="rounded-lg border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-4 py-2.5 text-xs text-[#f87171]">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={saving || !currentPassword || !newPassword || !confirmPassword}
        className="rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] px-5 py-2.5 text-sm font-bold text-[#1C2740] transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {saving ? t('password_change_saving') : t('password_change_btn')}
      </button>
    </form>
  );
}
