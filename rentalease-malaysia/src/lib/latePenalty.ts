// Pure calculator for contract-linked overdue rent late penalties (integer-sen rounded).
import { getRentOverdueDays } from './rentReminders';

function roundSen(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface LatePenaltyInput {
  dueDate: Date;
  monthlyRent: number;
  status: string;
  gracePeriodDays?: number | null;
  latePenaltyType?: string | null;
  latePenaltyAmount?: number | null;
  lateFeeWaivedAt?: Date | string | null;
  now?: Date;
}

export interface LatePenaltyResult {
  overdueDays: number;
  rawDaysPastDue: number;
  inGracePeriod: boolean;
  rawFee: number;
  effectiveFee: number;
  totalPayable: number;
  waived: boolean;
  policySummary: string | null;
}

function buildPolicySummary(
  type: string,
  amount: number,
  graceDays: number,
): string | null {
  if (type === 'NONE' || amount <= 0) return null;
  const graceSuffix = graceDays > 0 ? ` (${graceDays}-day grace)` : '';
  if (type === 'FLAT') return `RM ${amount.toFixed(2)} flat${graceSuffix}`;
  if (type === 'PERCENTAGE') return `${amount}% of rent${graceSuffix}`;
  if (type === 'PER_DAY') return `RM ${amount.toFixed(2)}/day${graceSuffix}`;
  return null;
}

export function calculateRentLatePenalty(input: LatePenaltyInput): LatePenaltyResult {
  const rent = Number.isFinite(input.monthlyRent) ? Math.max(0, input.monthlyRent) : 0;
  const graceDays = Math.max(0, Math.trunc(input.gracePeriodDays ?? 0));
  const penaltyType = (input.latePenaltyType ?? 'NONE').toUpperCase();
  const penaltyAmount =
    input.latePenaltyAmount !== null &&
    input.latePenaltyAmount !== undefined &&
    Number.isFinite(Number(input.latePenaltyAmount))
      ? Math.max(0, Number(input.latePenaltyAmount))
      : 0;

  const policySummary = buildPolicySummary(penaltyType, penaltyAmount, graceDays);

  if (input.status === 'PAID' || input.status === 'WAIVED') {
    return {
      overdueDays: 0,
      rawDaysPastDue: 0,
      inGracePeriod: false,
      rawFee: 0,
      effectiveFee: 0,
      totalPayable: roundSen(rent),
      waived: false,
      policySummary,
    };
  }

  const now = input.now ?? new Date();
  const rawDaysPastDue = getRentOverdueDays(input.dueDate, 0, now);
  const overdueDays = getRentOverdueDays(input.dueDate, graceDays, now);
  const inGracePeriod = rawDaysPastDue > 0 && overdueDays === 0;

  let rawFee = 0;
  if (overdueDays > 0 && penaltyAmount > 0) {
    if (penaltyType === 'FLAT') {
      rawFee = roundSen(penaltyAmount);
    } else if (penaltyType === 'PERCENTAGE') {
      rawFee = roundSen(rent * (penaltyAmount / 100));
    } else if (penaltyType === 'PER_DAY') {
      rawFee = roundSen(penaltyAmount * overdueDays);
    }
  }

  const waived = Boolean(input.lateFeeWaivedAt);
  const effectiveFee = waived ? 0 : rawFee;

  return {
    overdueDays,
    rawDaysPastDue,
    inGracePeriod,
    rawFee,
    effectiveFee,
    totalPayable: roundSen(rent + effectiveFee),
    waived,
    policySummary,
  };
}
