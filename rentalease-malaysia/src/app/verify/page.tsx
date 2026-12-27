import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { LANG_COOKIE_NAME, resolveRequestLanguage } from '@/lib/langCookie';
import PublicVerifyClient from '@/components/verify/PublicVerifyClient';

export const dynamic = 'force-dynamic';

export default async function PublicVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ tx?: string; hash?: string; q?: string }>;
}) {
  const [session, params, cookieStore] = await Promise.all([
    getServerSession(authOptions),
    searchParams,
    cookies(),
  ]);
  const initialLang = resolveRequestLanguage(
    session?.user?.language,
    cookieStore.get(LANG_COOKIE_NAME)?.value,
  );
  const initialQuery = (params.tx ?? params.hash ?? params.q ?? '').trim();

  return (
    <PublicVerifyClient
      isAuthenticated={Boolean(session?.user)}
      initialLang={initialLang}
      initialQuery={initialQuery}
    />
  );
}
