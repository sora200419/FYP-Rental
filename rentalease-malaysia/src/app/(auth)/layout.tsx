import { cookies } from 'next/headers';
import { LanguageProvider } from '@/components/providers/LanguageProvider';
import { LANG_COOKIE_NAME, resolveRequestLanguage } from '@/lib/langCookie';

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const initialLang = resolveRequestLanguage(
    null,
    cookieStore.get(LANG_COOKIE_NAME)?.value,
  );

  return <LanguageProvider lang={initialLang}>{children}</LanguageProvider>;
}
