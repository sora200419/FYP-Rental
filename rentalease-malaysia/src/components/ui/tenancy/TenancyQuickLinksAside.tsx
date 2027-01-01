import Link from 'next/link';
import { t, type Language } from '@/lib/i18n';

export type QuickLinkIcon = 'agreement' | 'payments' | 'messages' | 'conditions' | 'maintenance';

export interface QuickLinkItem {
  href: string;
  label: string;
  icon: QuickLinkIcon;
  anchor?: boolean;
}

const ICON_PATHS: Record<QuickLinkIcon, string> = {
  agreement:
    'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  payments:
    'M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z',
  messages:
    'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
  conditions:
    'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  maintenance:
    'M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z',
};

const LINK_CLS =
  'flex items-center gap-3 rounded-xl border border-[rgba(196,154,60,0.2)] bg-[#1C2740] px-4 py-3 text-sm font-medium text-[#C49A3C] hover:bg-[rgba(196,154,60,0.08)] transition-colors';

export function TenancyQuickLinksAside({
  links,
  lang,
}: {
  links: QuickLinkItem[];
  lang: Language;
}) {
  return (
    <aside className="rounded-2xl border border-[rgba(196,154,60,0.12)] bg-[rgba(196,154,60,0.06)] p-5">
      <h2 className="text-sm font-semibold text-[#E8B84B]">{t('ten_quick_actions', lang)}</h2>
      <div className="mt-4 space-y-3">
        {links.map((item) => {
          const content = (
            <>
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={ICON_PATHS[item.icon]} />
              </svg>
              {item.label}
            </>
          );
          return item.anchor ? (
            <a key={item.href} href={item.href} className={LINK_CLS}>
              {content}
            </a>
          ) : (
            <Link key={item.href} href={item.href} className={LINK_CLS}>
              {content}
            </Link>
          );
        })}
      </div>
    </aside>
  );
}
