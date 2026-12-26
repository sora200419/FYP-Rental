export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
  skip: number;
}

/**
 * Parses a 1-indexed page query parameter into a bounded safe integer.
 * Falls back to 1 on missing, non-numeric, or non-positive values.
 */
export function parsePageParam(
  raw: string | null | undefined,
  maxPage = 10000,
): number {
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  const safeMax = Number.isFinite(maxPage) && maxPage >= 1 ? Math.floor(maxPage) : 10000;
  return Math.min(Math.floor(parsed), safeMax);
}

/**
 * Parses a page-size/limit query parameter into [1, maxLimit].
 */
export function parseLimitParam(
  raw: string | null | undefined,
  defaultLimit = 20,
  maxLimit = 100,
): number {
  const safeMax = Math.max(1, Math.floor(maxLimit));
  const safeDefault = Math.min(Math.max(1, Math.floor(defaultLimit)), safeMax);
  if (!raw) return safeDefault;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return safeDefault;
  return Math.min(Math.floor(parsed), safeMax);
}

/**
 * Computes consistent pagination metadata and Prisma `skip` offset.
 */
export function buildPaginationMeta(input: {
  total: number;
  page: number;
  pageSize: number;
}): PaginationMeta {
  const total = Math.max(0, Math.floor(input.total));
  const pageSize = Math.max(1, Math.floor(input.pageSize));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(input.page)), totalPages);
  const skip = (page - 1) * pageSize;

  return {
    page,
    pageSize,
    total,
    totalPages,
    hasPrev: page > 1,
    hasNext: page < totalPages,
    skip,
  };
}

/**
 * Builds a relative pagination href preserving non-empty query parameters.
 */
export function buildPageHref(
  basePath: string,
  params: Record<string, string | null | undefined>,
  page: number,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'page') continue;
    if (value !== null && value !== undefined && value !== '') {
      search.set(key, value);
    }
  }
  search.set('page', String(Math.max(1, Math.floor(page))));
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
