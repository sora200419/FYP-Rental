import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { toLanguage } from '@/lib/i18n';
import PublicVerifyClient from '@/components/verify/PublicVerifyClient';

export const dynamic = 'force-dynamic';

export default async function PublicVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ tx?: string; hash?: string; q?: string }>;
}) {
  const [session, params] = await Promise.all([
    getServerSession(authOptions),
    searchParams,
  ]);
  const initialLang = toLanguage(session?.user?.language);
  const initialQuery = (params.tx ?? params.hash ?? params.q ?? '').trim();

  return (
    <PublicVerifyClient
      isAuthenticated={Boolean(session?.user)}
      initialLang={initialLang}
      initialQuery={initialQuery}
    />
  );
}
