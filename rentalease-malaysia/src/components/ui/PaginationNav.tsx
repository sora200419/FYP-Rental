import Link from 'next/link';
import { buildPageHref } from '@/lib/pagination';

interface PaginationNavProps {
  basePath: string;
  params?: Record<string, string | null | undefined>;
  page: number;
  totalPages: number;
  total: number;
  itemLabel?: string;
}

export default function PaginationNav({
  basePath,
  params = {},
  page,
  totalPages,
  total,
  itemLabel = 'items',
}: PaginationNavProps) {
  if (totalPages <= 1) return null;

  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav
      aria-label="Pagination"
      className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(196,154,60,0.15)] bg-[#1C2740] px-4 py-3"
    >
      <p className="text-xs text-white/50">
        Page <span className="font-semibold text-[#E8B84B]">{page}</span> of{' '}
        <span className="font-semibold text-white/80">{totalPages}</span>{' '}
        <span className="text-white/35">
          ({total.toLocaleString('en-MY')} {itemLabel})
        </span>
      </p>

      <div className="flex items-center gap-2">
        {hasPrev ? (
          <Link
            href={buildPageHref(basePath, params, page - 1)}
            className="rounded-lg border border-[rgba(196,154,60,0.2)] bg-[#0f172a] px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:border-[rgba(196,154,60,0.45)] hover:text-[#E8B84B]"
          >
            ← Previous
          </Link>
        ) : (
          <span className="cursor-not-allowed rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-white/25">
            ← Previous
          </span>
        )}

        {hasNext ? (
          <Link
            href={buildPageHref(basePath, params, page + 1)}
            className="rounded-lg border border-[rgba(196,154,60,0.2)] bg-[#0f172a] px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:border-[rgba(196,154,60,0.45)] hover:text-[#E8B84B]"
          >
            Next →
          </Link>
        ) : (
          <span className="cursor-not-allowed rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-white/25">
            Next →
          </span>
        )}
      </div>
    </nav>
  );
}
