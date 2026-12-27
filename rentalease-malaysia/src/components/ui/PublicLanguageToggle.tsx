'use client';

import { useRouter } from 'next/navigation';
import { setLanguageCookie } from '@/lib/langCookie';
import type { Language } from '@/lib/i18n';

interface Props {
  lang: Language;
  onChange?: (next: Language) => void;
  className?: string;
}

export default function PublicLanguageToggle({ lang, onChange, className = '' }: Props) {
  const router = useRouter();

  const select = (next: Language) => {
    setLanguageCookie(next);
    if (onChange) {
      onChange(next);
    } else {
      router.refresh();
    }
  };

  return (
    <div
      className={`inline-flex rounded-lg border border-white/10 bg-[#1C2740] p-0.5 text-xs font-semibold ${className}`}
      role="group"
      aria-label="Language toggle"
    >
      {(['en', 'ms'] as const).map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => select(code)}
          aria-pressed={lang === code}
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
  );
}
