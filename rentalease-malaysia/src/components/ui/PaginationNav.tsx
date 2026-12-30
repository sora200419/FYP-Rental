import Link from 'next/link';
import { buildPageHref } from '@/lib/pagination';
import { t, type Language } from '@/lib/i18n';

interface PaginationNavProps {
  basePath: string;
  params?: Record<string, string | null | undefined>;
  page: number;
  totalPages: number;
  total: number;
  itemLabel?: string;
  lang?: Language;
}

export default function PaginationNav({
  basePath,
  params = {},
  page,
  totalPages,
  total,
  itemLabel,
  lang = 'en',
}: PaginationNavProps) {
  if (totalPages <= 1) return null;

  const hasPrev = page > 1;
  const hasNext = page < totalPages;
  const resolvedLabel = itemLabel ?? t('pg_default_items', lang);

  return (
    <nav
      aria-label={t('pg_aria', lang)}
      className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] px-4 py-3"
    >
      <p className="text-xs text-white/50">
        {t('pg_summary', lang, {
          page,
          totalPages,
          total: total.toLocaleString('en-MY'),
          itemLabel: resolvedLabel,
        })}
      </p>

      <div className="flex items-center gap-2">
        {hasPrev ? (
          <Link
            href={buildPageHref(basePath, params, page - 1)}
            className="rounded-lg border border-[rgba(196,154,60,0.2)] bg-[#0f172a] px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:border-[rgba(196,154,60,0.45)] hover:text-[#E8B84B]"
          >
            {t('pg_prev', lang)}
          </Link>
        ) : (
          <span className="cursor-not-allowed rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-white/25">
            {t('pg_prev', lang)}
          </span>
        )}

        {hasNext ? (
          <Link
            href={buildPageHref(basePath, params, page + 1)}
            className="rounded-lg border border-[rgba(196,154,60,0.2)] bg-[#0f172a] px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:border-[rgba(196,154,60,0.45)] hover:text-[#E8B84B]"
          >
            {t('pg_next', lang)}
          </Link>
        ) : (
          <span className="cursor-not-allowed rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-white/25">
            {t('pg_next', lang)}
          </span>
        )}
      </div>
    </nav>
  );
}
