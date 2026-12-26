import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { toLanguage } from '@/lib/i18n';
import LandingPageClient from '@/components/landing/LandingPageClient';

export default async function Home() {
  const session = await getServerSession(authOptions);
  const initialLang = toLanguage(session?.user?.language);

  return (
    <LandingPageClient
      isAuthenticated={Boolean(session?.user)}
      initialLang={initialLang}
    />
  );
}
