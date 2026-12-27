// Malaysia LHDN Stamp Duty calculator for residential tenancy agreements.
// Reflects Finance Act 2024 [Act 862] amendments to Stamp Act 1949,
// First Schedule, Item 49(a) (effective 1 Jan 2025; Phase 1 Self-Assessment
// via MyTax e-Duti Setem effective 1 Jan 2026):
//   - The legacy RM 2,400 annual rent exemption was REPEALED on 1 Jan 2025.
//   - Duty is charged on every RM 250 (or part thereof) of annual rent:
//       * <= 12 months (not exceeding 1 year): RM 1 per RM 250
//       * 13..36 months (> 1 yr to 3 yrs):     RM 3 per RM 250
//       * 37..60 months (> 3 yrs to 5 yrs):    RM 5 per RM 250
//       * > 60 months (> 5 yrs or indefinite): RM 7 per RM 250
//   - Minimum duty per instrument (Section 36CB): RM 10 (when annual rent > 0).
//   - Counterpart / extra stamped copies: RM 10 per copy.
//   - Filing deadline (Section 47): 30 days from execution via e-Duti Setem.
//   - Late stamping penalty (Section 47A):
//       * 1..90 days late: max(RM 50, 10% of deficient duty)
//       * > 90 days late:  max(RM 100, 20% of deficient duty)

export type StampDutyBand = 'UP_TO_1_YEAR' | '1_TO_3_YEARS' | '3_TO_5_YEARS' | 'OVER_5_YEARS';

export interface StampDutyInput {
  monthlyRent: number;
  durationMonths: number;
  extraCopies?: number;
}

export interface StampDutyResult {
  monthlyRent: number;
  annualRent: number;
  durationMonths: number;
  chargeableUnits: number;
  ratePerUnit: number;
  band: StampDutyBand;
  rawDuty: number;
  minimumApplied: boolean;
  originalDuty: number;
  extraCopies: number;
  copyDuty: number;
  totalDuty: number;
  filingDeadlineDays: 30;
}

const MALAYSIA_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kuala_Lumpur',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function toMalaysiaYmd(value: Date | string): [number, number, number] {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return [1970, 1, 1];
  const formatted = MALAYSIA_DATE_FMT.format(date);
  const [y, m, d] = formatted.split('-').map(Number);
  return [y, m, d];
}

export function calculateDurationMonths(
  startDate: Date | string,
  endDate: Date | string,
): number {
  const start = startDate instanceof Date ? startDate : new Date(startDate);
  const end = endDate instanceof Date ? endDate : new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  if (end.getTime() <= start.getTime()) return 1;

  const [sy, sm, sd] = toMalaysiaYmd(start);
  const [ey, em, ed] = toMalaysiaYmd(end);

  let months = (ey - sy) * 12 + (em - sm);
  if (ed > sd) months += 1;
  return Math.max(1, months);
}

export function getStampDutyRate(durationMonths: number): {
  band: StampDutyBand;
  ratePerUnit: number;
} {
  if (durationMonths <= 12) {
    return { band: 'UP_TO_1_YEAR', ratePerUnit: 1 };
  }
  if (durationMonths <= 36) {
    return { band: '1_TO_3_YEARS', ratePerUnit: 3 };
  }
  if (durationMonths <= 60) {
    return { band: '3_TO_5_YEARS', ratePerUnit: 5 };
  }
  return { band: 'OVER_5_YEARS', ratePerUnit: 7 };
}

export function calculateMalaysianStampDuty(input: StampDutyInput): StampDutyResult {
  const monthlyRent =
    Number.isFinite(input.monthlyRent) && input.monthlyRent > 0 ? input.monthlyRent : 0;
  const durationMonths = Math.max(
    1,
    Number.isFinite(input.durationMonths) ? Math.floor(input.durationMonths) : 1,
  );
  const extraCopies = Math.max(
    0,
    Number.isFinite(input.extraCopies ?? 1) ? Math.floor(input.extraCopies ?? 1) : 1,
  );

  const annualRent = Math.round(monthlyRent * 12 * 100) / 100;
  const { band, ratePerUnit } = getStampDutyRate(durationMonths);
  const chargeableUnits = annualRent > 0 ? Math.ceil(annualRent / 250) : 0;
  const rawDuty = chargeableUnits * ratePerUnit;
  const minimumApplied = annualRent > 0 && rawDuty < 10;
  const originalDuty = annualRent > 0 ? Math.max(10, rawDuty) : 0;
  const copyDuty = annualRent > 0 ? extraCopies * 10 : 0;
  const totalDuty = originalDuty + copyDuty;

  return {
    monthlyRent,
    annualRent,
    durationMonths,
    chargeableUnits,
    ratePerUnit,
    band,
    rawDuty,
    minimumApplied,
    originalDuty,
    extraCopies,
    copyDuty,
    totalDuty,
    filingDeadlineDays: 30,
  };
}

export function calculateLateStampingPenalty(
  dutyAmount: number,
  daysLate: number,
): number {
  const duty = Number.isFinite(dutyAmount) && dutyAmount > 0 ? dutyAmount : 0;
  const late = Number.isFinite(daysLate) ? Math.floor(daysLate) : 0;
  if (duty <= 0 || late <= 0) return 0;

  if (late <= 90) {
    return Math.max(50, Math.round(duty * 0.1 * 100) / 100);
  }
  return Math.max(100, Math.round(duty * 0.2 * 100) / 100);
}

export interface StampingDeadlineInfo {
  signedDateIso: string;
  deadlineIso: string;
  daysRemaining: number;
  daysLate: number;
  isOverdue: boolean;
  penaltyBand: 'NONE' | '1_TO_90_DAYS' | 'OVER_90_DAYS';
}

function isoToUtcDayNumber(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Computes the 30-day LHDN stamping deadline (Stamp Act 1949 s.47) in Malaysia time.
 */
export function getStampingDeadlineInfo(
  signedAt: Date | string,
  now: Date = new Date(),
): StampingDeadlineInfo {
  const [sy, sm, sd] = toMalaysiaYmd(signedAt);
  const signedDateIso = `${String(sy).padStart(4, '0')}-${String(sm).padStart(2, '0')}-${String(sd).padStart(2, '0')}`;
  const signedDay = isoToUtcDayNumber(signedDateIso);
  const deadlineDay = signedDay + 30;
  const deadlineIso = new Date(deadlineDay * 86_400_000).toISOString().slice(0, 10);

  const [ny, nm, nd] = toMalaysiaYmd(now);
  const todayIso = `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
  const todayDay = isoToUtcDayNumber(todayIso);

  const daysRemaining = deadlineDay - todayDay;
  const daysLate = daysRemaining < 0 ? Math.abs(daysRemaining) : 0;
  const isOverdue = daysLate > 0;
  const penaltyBand: StampingDeadlineInfo['penaltyBand'] =
    daysLate === 0 ? 'NONE' : daysLate <= 90 ? '1_TO_90_DAYS' : 'OVER_90_DAYS';

  return {
    signedDateIso,
    deadlineIso,
    daysRemaining,
    daysLate,
    isOverdue,
    penaltyBand,
  };
}
