/**
 * Integer-sen financial arithmetic helpers.
 * Avoids IEEE-754 floating-point drift (e.g. 0.1 + 0.2 === 0.30000000000000004)
 * across Prisma Decimal strings, numbers, and aggregation totals.
 */

export type MoneyLike = number | string | { toString(): string } | null | undefined;

export function toSen(value: MoneyLike): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromSen(sen: number): number {
  if (!Number.isFinite(sen)) return 0;
  return Math.round(sen) / 100;
}

export function sumMoney(values: Iterable<MoneyLike>): number {
  let totalSen = 0;
  for (const value of values) {
    totalSen += toSen(value);
  }
  return fromSen(totalSen);
}

export function formatRM(amount: MoneyLike, locale = 'en-MY'): string {
  const safeValue = fromSen(toSen(amount));
  return `RM ${safeValue.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
