import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { LANG_COOKIE_NAME, resolveRequestLanguage } from '@/lib/langCookie';
import LandingPageClient from '@/components/landing/LandingPageClient';

export default async function Home() {
  const [session, cookieStore] = await Promise.all([
    getServerSession(authOptions),
    cookies(),
  ]);
  const initialLang = resolveRequestLanguage(
    session?.user?.language,
    cookieStore.get(LANG_COOKIE_NAME)?.value,
  );

  return (
    <LandingPageClient
      isAuthenticated={Boolean(session?.user)}
      initialLang={initialLang}
    />
  );
}
