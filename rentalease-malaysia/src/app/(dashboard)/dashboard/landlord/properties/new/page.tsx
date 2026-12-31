import Link from 'next/link';
import PropertyForm from '@/components/ui/PropertyForm';
import { getCachedSession } from '@/lib/serverSession';
import { t, toLanguage } from '@/lib/i18n';

export default async function NewPropertyPage() {
  const session = await getCachedSession();
  const lang = toLanguage(session?.user.language);

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-2 text-sm text-white/40 mb-6">
        <Link href="/dashboard/landlord/properties" className="hover:text-[#C49A3C] transition-colors">
          {t('prop_title', lang)}
        </Link>
        <span>/</span>
        <span className="text-white/70 font-medium">{t('prop_new_breadcrumb', lang)}</span>
      </div>

      <div className="bg-[#1C2740] rounded-xl border border-[rgba(196,154,60,0.15)] p-8">
        <h1 className="text-xl font-bold text-white mb-1">{t('prop_new_title', lang)}</h1>
        <p className="text-white/40 text-sm mb-7">
          {t('prop_new_desc', lang)}
        </p>
        <PropertyForm mode="create" />
      </div>
    </div>
  );
}
