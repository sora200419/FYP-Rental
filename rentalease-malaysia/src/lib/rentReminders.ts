// Pure helpers for rent due-soon and overdue reminder scheduling (Malaysia calendar days).
import { addCalendarDaysIso, malaysiaTodayIso, utcDateOnly } from './malaysiaTime';

function isoDayNumber(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function isRentDueInDays(
  dueDate: Date,
  daysAhead: number,
  now: Date = new Date(),
): boolean {
  const targetIso = addCalendarDaysIso(malaysiaTodayIso(now), Math.trunc(daysAhead));
  return utcDateOnly(dueDate) === targetIso;
}

export function getRentOverdueDays(
  dueDate: Date,
  gracePeriodDays = 0,
  now: Date = new Date(),
): number {
  const deadlineIso = addCalendarDaysIso(
    utcDateOnly(dueDate),
    Math.max(0, Math.trunc(gracePeriodDays)),
  );
  const diff = isoDayNumber(malaysiaTodayIso(now)) - isoDayNumber(deadlineIso);
  return diff > 0 ? diff : 0;
}

export function shouldSendOverdueReminder(overdueDays: number): boolean {
  return overdueDays === 1 || overdueDays === 7 || overdueDays === 14;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatRentMonthLabel(dueDate: Date): string {
  const monthIdx = dueDate.getUTCMonth();
  const year = dueDate.getUTCFullYear();
  return `${MONTH_NAMES[monthIdx] ?? 'Month'} ${year}`;
}
