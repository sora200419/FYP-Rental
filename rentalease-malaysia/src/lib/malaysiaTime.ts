export const MALAYSIA_TIME_ZONE = 'Asia/Kuala_Lumpur';

const mytDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: MALAYSIA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getMalaysiaDateParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const parts = mytDateFormatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? 0);
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? 0);
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? 0);
  return { year, month, day };
}

export function malaysiaTodayIso(now: Date = new Date()): string {
  const { year, month, day } = getMalaysiaDateParts(now);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function utcDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addCalendarDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * True only after the calendar date has fully ended in Malaysia time (UTC+8).
 * Prevents expiring a tenancy stored as YYYY-MM-DDT00:00:00Z early on its final day.
 */
export function hasCalendarDatePassedInMalaysia(
  calendarDate: Date,
  now: Date = new Date(),
): boolean {
  return malaysiaTodayIso(now) > utcDateOnly(calendarDate);
}

/**
 * True only after dueDate + gracePeriodDays has fully ended in Malaysia time.
 */
export function isPaymentOverdueInMalaysia(
  dueDate: Date,
  gracePeriodDays = 0,
  now: Date = new Date(),
): boolean {
  const deadlineIso = addCalendarDaysIso(
    utcDateOnly(dueDate),
    Math.max(0, Math.trunc(gracePeriodDays)),
  );
  return malaysiaTodayIso(now) > deadlineIso;
}

/**
 * Returns midnight UTC for tomorrow in Malaysia time, used as the lower bound
 * when waiving future PENDING rent payments on immediate termination.
 */
export function startOfNextMalaysiaDayUtcDate(now: Date = new Date()): Date {
  return new Date(`${addCalendarDaysIso(malaysiaTodayIso(now), 1)}T00:00:00.000Z`);
}
