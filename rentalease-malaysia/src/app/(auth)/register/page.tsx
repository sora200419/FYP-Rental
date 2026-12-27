'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { passwordSchema, PASSWORD_MIN_LENGTH } from '@/lib/passwordPolicy';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useT } from '@/components/providers/LanguageProvider';
import PublicLanguageToggle from '@/components/ui/PublicLanguageToggle';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { formatMalaysianIcInput, isValidMalaysianIc } from '@/lib/icRedaction';

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().email('Invalid email address').max(254),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
    role: z.enum(['LANDLORD', 'TENANT']),
    phone: z.string().trim().min(1, 'Phone number is required').max(30),
    icNumber: z
      .string()
      .trim()
      .min(1, 'IC number is required')
      .refine(isValidMalaysianIc, 'Enter a valid 12-digit Malaysian IC number (e.g. 900101-14-5678)'),
    acceptedTerms: z.literal(true, {
      message: 'You must agree to the Terms of Service and Privacy Policy',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type RegisterFormData = z.infer<typeof registerSchema>;

const INPUT = 'w-full rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(196,154,60,0.5)] focus:outline-none focus:ring-0 transition-colors';
const LABEL = 'mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-white/40';

export default function RegisterPage() {
  const { t, lang } = useT();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'TENANT', acceptedTerms: false as unknown as true },
  });

  const onSubmit = async (data: RegisterFormData) => {
    setIsLoading(true);
    setServerError(null);

    try {
      const { confirmPassword, acceptedTerms, ...fields } = data;
      void confirmPassword;
      const formData = new FormData();
      Object.entries(fields).forEach(([key, value]) => {
        if (value !== undefined && value !== '') formData.append(key, value);
      });
      formData.append('acceptedTerms', String(acceptedTerms));

      const response = await fetch('/api/register', { method: 'POST', body: formData });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        setServerError(result?.error || 'Registration failed');
        return;
      }

      router.push('/login?registered=true&verifyEmail=pending');
    } catch {
      setServerError('Network error. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0f172a] flex items-center justify-center px-4 py-12">
      {/* Decorative gold rings — top right */}
      <div className="pointer-events-none absolute -top-24 -right-24">
        <div className="h-[400px] w-[400px] rounded-full border border-[rgba(196,154,60,0.08)]" />
        <div className="absolute inset-10 rounded-full border border-[rgba(196,154,60,0.06)]" />
        <div className="absolute inset-20 rounded-full border border-[rgba(196,154,60,0.04)]" />
      </div>
      {/* Decorative gold rings — bottom left */}
      <div className="pointer-events-none absolute -bottom-16 -left-16">
        <div className="h-[300px] w-[300px] rounded-full border border-[rgba(196,154,60,0.06)]" />
        <div className="absolute inset-8 rounded-full bg-[rgba(196,154,60,0.02)]" />
      </div>

      {/* Glass card */}
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[rgba(196,154,60,0.25)] bg-[rgba(28,39,64,0.75)] p-8 shadow-2xl backdrop-blur-md">
        <div className="mb-4 flex justify-end">
          <PublicLanguageToggle lang={lang} />
        </div>
        {/* Logo */}
        <div className="mb-8 text-center">
          <Link href="/" className="inline-block group">
            <p className="font-serif text-base font-bold tracking-[0.3em] text-[#C49A3C] group-hover:text-[#E8B84B] uppercase transition-colors">
              RentalEase
            </p>
            <div className="mx-auto mt-2 h-px w-10 bg-gradient-to-r from-transparent via-[#C49A3C] to-transparent" />
            <p className="mt-2 text-[10px] uppercase tracking-widest text-white/30">Malaysia</p>
          </Link>
        </div>

        <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4">
          <div>
            <label className={LABEL}>{t('auth_full_name')}</label>
            <input
              {...register('name')}
              type="text"
              placeholder="e.g. Ahmad bin Abdullah"
              className={INPUT}
            />
            {errors.name && <p className="mt-1 text-xs text-[#f87171]">{errors.name.message}</p>}
          </div>

          <div>
            <label className={LABEL}>{t('auth_email')}</label>
            <input
              {...register('email')}
              type="email"
              placeholder="you@example.com"
              className={INPUT}
            />
            {errors.email && <p className="mt-1 text-xs text-[#f87171]">{errors.email.message}</p>}
          </div>

          <div>
            <label className={LABEL}>{t('auth_phone')}</label>
            <input
              {...register('phone')}
              type="tel"
              placeholder="e.g. 012-3456789"
              className={INPUT}
            />
            {errors.phone && <p className="mt-1 text-xs text-[#f87171]">{errors.phone.message}</p>}
          </div>

          <div>
            <label className={LABEL}>
              {t('auth_ic_number')} <span className="text-[#f87171]">*</span>
            </label>
            {(() => {
              const { ref: icRef, onChange: icRhfOnChange, ...icRest } = register('icNumber');
              return (
                <input
                  {...icRest}
                  ref={icRef}
                  type="text"
                  placeholder="e.g. 900101-14-5678"
                  maxLength={14}
                  className={INPUT}
                  onChange={(e) => {
                    const el = e.target;
                    const { formatted, cursor } = formatMalaysianIcInput(
                      el.value,
                      el.selectionStart,
                    );
                    el.value = formatted;
                    requestAnimationFrame(() => el.setSelectionRange(cursor, cursor));
                    void icRhfOnChange(e);
                  }}
                />
              );
            })()}
            {errors.icNumber ? (
              <p className="mt-1 text-xs text-[#f87171]">{errors.icNumber.message}</p>
            ) : (
              <p className="mt-1 text-xs text-white/25">{t('auth_ic_hint')}</p>
            )}
          </div>

          <PasswordInput
            registration={register('password')}
            label={t('auth_password')}
            placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
            error={errors.password?.message}
          />
          <PasswordInput
            registration={register('confirmPassword')}
            label={t('auth_confirm_password')}
            placeholder="Re-enter your password"
            error={errors.confirmPassword?.message}
          />

          <div>
            <label className={LABEL}>{t('auth_role_prompt')}</label>
            <div className="grid grid-cols-2 gap-3">
              {(['TENANT', 'LANDLORD'] as const).map((r) => (
                <label key={r} className="relative flex cursor-pointer">
                  <input {...register('role')} type="radio" value={r} className="sr-only peer" />
                  <div className="w-full text-center py-2.5 rounded-lg border border-white/10 bg-white/5 text-sm font-medium text-white/40 peer-checked:border-[rgba(196,154,60,0.5)] peer-checked:text-[#C49A3C] peer-checked:bg-[rgba(196,154,60,0.08)] transition-all">
                    {r === 'TENANT' ? t('auth_role_tenant') : t('auth_role_landlord')}
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-3">
            <label className="flex items-start gap-2.5 text-xs leading-relaxed text-white/65 cursor-pointer">
              <input
                {...register('acceptedTerms')}
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/25 bg-white/5 accent-[#C49A3C]"
              />
              <span>
                {t('auth_terms_prefix')}
                <Link href="/terms" target="_blank" className="text-[#E8B84B] underline hover:opacity-80">
                  {t('auth_terms_link')}
                </Link>
                {t('auth_and')}
                <Link href="/privacy" target="_blank" className="text-[#E8B84B] underline hover:opacity-80">
                  {t('auth_privacy_link')}
                </Link>
                {t('auth_terms_suffix')}
              </span>
            </label>
            {errors.acceptedTerms && (
              <p className="mt-1.5 text-xs text-[#f87171]">{errors.acceptedTerms.message}</p>
            )}
          </div>

          {serverError && (
            <div className="flex items-start gap-3 rounded-lg border border-[rgba(248,113,113,0.25)] bg-[rgba(248,113,113,0.08)] px-4 py-3 text-sm text-[#f87171]">
              <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {serverError}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-lg bg-gradient-to-br from-[#C49A3C] to-[#E8B84B] py-2.5 text-sm font-bold text-[#1C2740] transition-opacity disabled:opacity-50 hover:opacity-90"
          >
            {isLoading ? t('auth_creating_account') : t('auth_create_account')}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-white/40">
          {t('auth_already_have_account')}{' '}
          <Link href="/login" className="text-[#C49A3C] hover:text-[#E8B84B] transition-colors">
            {t('auth_sign_in')}
          </Link>
        </p>
        <p className="mt-3 text-center text-xs text-white/35">
          <Link href="/" className="hover:text-[#C49A3C] transition-colors">
            {t('auth_back_home')}
          </Link>
        </p>
      </div>
    </div>
  );
}
