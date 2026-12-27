'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useT } from '@/components/providers/LanguageProvider';
import { PasswordInput } from '@/components/ui/PasswordInput';

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export default function LoginForm() {
  const { t } = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const justRegistered = searchParams.get('registered') === 'true';
  const verifyEmailPending = searchParams.get('verifyEmail') === 'pending';
  const justVerifiedEmail = searchParams.get('emailVerified') === 'true';
  const justReset = searchParams.get('reset') === 'true';
  const justChangedPassword = searchParams.get('passwordChanged') === 'true';

  const [serverError, setServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<LoginFormData>({ resolver: zodResolver(loginSchema) });

  const emailValue = watch('email');
  const needsEmailVerification = Boolean(
    serverError && serverError.toLowerCase().includes('verify your email'),
  );

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true);
    setServerError(null);
    setResendMessage(null);

    const result = await signIn('credentials', {
      email: data.email,
      password: data.password,
      redirect: false,
    });

    setIsLoading(false);

    if (result?.error) {
      // NextAuth forwards the message thrown by authorize() (invalid
      // credentials, suspended/removed account, rate limit). Fall back to the
      // generic message for NextAuth's own error codes.
      setServerError(
        result.error === 'CredentialsSignin' ? 'Invalid email or password' : result.error,
      );
      return;
    }

    router.push('/dashboard');
    router.refresh();
  };

  const handleResendVerification = async () => {
    const trimmed = emailValue?.trim();
    if (!trimmed) {
      setResendMessage('Please enter your email address above first.');
      return;
    }
    setIsResending(true);
    setResendMessage(null);
    try {
      const res = await fetch('/api/verify-email/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      if (res.ok) {
        setResendMessage('If an unverified account exists, a new verification link has been sent.');
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setResendMessage(data?.error ?? 'Could not send verification email. Please try again later.');
      }
    } catch {
      setResendMessage('Network error. Please try again.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <>
      {justRegistered && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] px-4 py-3 text-sm text-[#4ade80]">
          <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          {verifyEmailPending
            ? 'Account created. Please check your inbox for the verification link before or after signing in.'
            : 'Account created. Please sign in.'}
        </div>
      )}

      {justVerifiedEmail && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] px-4 py-3 text-sm text-[#4ade80]">
          <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          Email verified successfully. You can now sign in.
        </div>
      )}

      {justReset && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] px-4 py-3 text-sm text-[#4ade80]">
          <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          Password reset successfully. Please sign in with your new password.
        </div>
      )}

      {justChangedPassword && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-[rgba(74,222,128,0.25)] bg-[rgba(74,222,128,0.08)] px-4 py-3 text-sm text-[#4ade80]">
          <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          Password updated successfully. Please sign in with your new password.
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-white/40">
            {t('auth_email')}
          </label>
          <input
            {...register('email')}
            type="email"
            placeholder="you@example.com"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0 transition-colors"
          />
          {errors.email && <p className="mt-1 text-xs text-[#f87171]">{errors.email.message}</p>}
        </div>

        <div>
          <PasswordInput
            registration={register('password')}
            label={t('auth_password')}
            placeholder={t('auth_password_placeholder')}
            error={errors.password?.message}
          />
          <div className="mt-1.5 text-right">
            <Link href="/forgot-password" className="text-xs text-[#C49A3C] hover:text-[#E8B84B] transition-colors">
              {t('auth_forgot_password')}
            </Link>
          </div>
        </div>

        {serverError && (
          <div className="space-y-2 rounded-lg border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-4 py-3 text-sm text-[#f87171]">
            <div className="flex items-start gap-3">
              <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>{serverError}</span>
            </div>
            {needsEmailVerification && (
              <div className="pl-7 space-y-1">
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  disabled={isResending}
                  className="text-xs font-semibold text-[#E8B84B] underline hover:opacity-80 disabled:opacity-50"
                >
                  {isResending ? 'Sending verification link…' : 'Resend verification email'}
                </button>
                {resendMessage && (
                  <p className="text-xs text-white/75">{resendMessage}</p>
                )}
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="w-full rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] py-2.5 text-sm font-bold text-[#1C2740] transition-opacity disabled:opacity-50 hover:opacity-90"
        >
          {isLoading ? t('auth_signing_in') : t('auth_sign_in')}
        </button>
      </form>
    </>
  );
}
