import { localeFor, type Language } from './i18n';

const MY_TIME_ZONE = 'Asia/Kuala_Lumpur';

const DEFAULT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
};

function toValidDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Formats an instant timestamp explicitly in Malaysia time (Asia/Kuala_Lumpur). */
export function formatDateMY(
  date: Date | string,
  lang: Language = 'en',
  options: Intl.DateTimeFormatOptions = DEFAULT_DATE_OPTIONS,
): string {
  return toValidDate(date).toLocaleDateString(localeFor(lang), {
    ...options,
    timeZone: MY_TIME_ZONE,
  });
}

/**
 * Formats a UTC-midnight calendar date (e.g. tenancy startDate/endDate or
 * rent dueDate) in UTC so it never shifts by a day on negative-offset hosts.
 */
export function formatCalendarDateUTC(
  date: Date | string,
  lang: Language = 'en',
  options: Intl.DateTimeFormatOptions = DEFAULT_DATE_OPTIONS,
): string {
  return toValidDate(date).toLocaleDateString(localeFor(lang), {
    ...options,
    timeZone: 'UTC',
  });
}

/** Formats a timestamp with date and time explicitly in Malaysia time. */
export function formatDateTimeMY(
  date: Date | string,
  lang: Language = 'en',
): string {
  return toValidDate(date).toLocaleString(localeFor(lang), {
    timeZone: MY_TIME_ZONE,
  });
}

/** Shared human-readable file size formatter (B / KB / MB). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const PILL_BASE =
  'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium';

export const TENANCY_STATUS_PILL: Record<string, string> = {
  INVITED: `${PILL_BASE} bg-[rgba(251,191,36,0.08)] text-[#E8B84B] ring-1 ring-[rgba(251,191,36,0.25)] ring-inset`,
  PENDING: `${PILL_BASE} bg-[rgba(196,154,60,0.06)] text-[#C49A3C] ring-1 ring-[rgba(196,154,60,0.2)] ring-inset`,
  ACTIVE: `${PILL_BASE} bg-[rgba(74,222,128,0.08)] text-[#4ade80] ring-1 ring-[rgba(74,222,128,0.25)] ring-inset`,
  EXPIRED: `${PILL_BASE} bg-white/5 text-white/50 ring-1 ring-white/10 ring-inset`,
  TERMINATED: `${PILL_BASE} bg-[rgba(248,113,113,0.08)] text-[#f87171] ring-1 ring-[rgba(248,113,113,0.25)] ring-inset`,
};

export const AGREEMENT_STATUS_PILL: Record<string, string> = {
  DRAFT: `${PILL_BASE} bg-white/5 text-white/50 ring-1 ring-white/10 ring-inset`,
  FINALIZED: `${PILL_BASE} bg-[rgba(74,222,128,0.08)] text-[#4ade80] ring-1 ring-[rgba(74,222,128,0.25)] ring-inset`,
  PENDING_SIGNATURE_PROOF: `${PILL_BASE} bg-[rgba(196,154,60,0.06)] text-[#C49A3C] ring-1 ring-[rgba(196,154,60,0.2)] ring-inset`,
  SIGNED: `${PILL_BASE} bg-[rgba(74,222,128,0.08)] text-[#4ade80] ring-1 ring-[rgba(74,222,128,0.25)] ring-inset`,
  NEGOTIATING: `${PILL_BASE} bg-[rgba(251,191,36,0.1)] text-[#E8B84B] ring-1 ring-[rgba(251,191,36,0.3)] ring-inset`,
};

export const PAYMENT_STATUS_PILL: Record<string, string> = {
  PAID: `${PILL_BASE} bg-[rgba(74,222,128,0.08)] text-[#4ade80] ring-1 ring-[rgba(74,222,128,0.25)] ring-inset`,
  UNDER_REVIEW: `${PILL_BASE} bg-[rgba(196,154,60,0.06)] text-[#C49A3C] ring-1 ring-[rgba(196,154,60,0.2)] ring-inset`,
  PENDING: `${PILL_BASE} bg-white/5 text-white/50 ring-1 ring-white/10 ring-inset`,
  WAIVED: `${PILL_BASE} bg-white/5 text-white/40 ring-1 ring-white/10 ring-inset`,
  OVERDUE: `${PILL_BASE} bg-[rgba(248,113,113,0.08)] text-[#f87171] ring-1 ring-[rgba(248,113,113,0.25)] ring-inset`,
};
