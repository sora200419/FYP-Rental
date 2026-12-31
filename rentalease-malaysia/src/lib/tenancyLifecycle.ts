import { startOfNextMalaysiaDayUtcDate } from './malaysiaTime';

type DepositAmountLike = number | string | { toString(): string } | null | undefined;

export function isZeroDeposit(depositAmount?: DepositAmountLike): boolean {
  if (depositAmount == null) return false;
  const numeric = Number(depositAmount);
  return Number.isFinite(numeric) && numeric <= 0;
}

export function isDepositSatisfied({
  depositStatus,
  depositAmount,
}: {
  depositStatus?: string | null;
  depositAmount?: DepositAmountLike;
}): boolean {
  return depositStatus === 'PAID' || isZeroDeposit(depositAmount);
}

type RenewalPeriodInput = {
  currentEndDate: Date;
  startDate: Date;
  endDate: Date;
  today?: Date;
};

type TenancyActivationInput = {
  currentTenancyStatus: string;
  depositStatus?: string | null;
  depositAmount?: DepositAmountLike;
  agreementStatus?: string | null;
};

type MoveInConditionReportInput = {
  tenancyStatus: string;
  depositStatus?: string | null;
  depositAmount?: DepositAmountLike;
};

type RentPaymentLifecycleInput = {
  paymentStatus: string;
  dueDate: Date;
  tenancyStatus: string;
  terminatedAt?: Date | string | null;
};

function dateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function validateRenewalPeriod({
  currentEndDate,
  startDate,
  endDate,
  today = new Date(),
}: RenewalPeriodInput) {
  if (dateOnly(startDate) < dateOnly(today)) {
    return 'Start date cannot be in the past';
  }

  if (endDate <= startDate) {
    return 'End date must be after start date';
  }

  if (dateOnly(startDate) <= dateOnly(currentEndDate)) {
    return 'Renewal must start after the current tenancy end date.';
  }

  return null;
}

export function validateImmediateTerminationDate(
  terminationDate: Date,
  now = new Date(),
  minDate?: Date,
) {
  if (terminationDate.getTime() > now.getTime()) {
    return 'Future termination dates are not supported. Use the termination action on the actual termination date.';
  }

  if (minDate && terminationDate.getTime() < minDate.getTime()) {
    return 'Termination date cannot be earlier than the tenancy start date.';
  }

  return null;
}

export function getTenancyStatusAfterAgreementSignatureApproval({
  currentTenancyStatus,
  depositStatus,
  depositAmount,
}: TenancyActivationInput) {
  if (currentTenancyStatus === 'TERMINATED' || currentTenancyStatus === 'EXPIRED') {
    return currentTenancyStatus;
  }

  return isDepositSatisfied({ depositStatus, depositAmount }) ? 'ACTIVE' : 'PENDING';
}

export function getTenancyStatusAfterDepositApproval({
  currentTenancyStatus,
  agreementStatus,
}: TenancyActivationInput) {
  if (currentTenancyStatus === 'TERMINATED' || currentTenancyStatus === 'EXPIRED') {
    return currentTenancyStatus;
  }

  return agreementStatus === 'SIGNED' ? 'ACTIVE' : 'PENDING';
}

export function canCreateMoveInConditionReport({
  tenancyStatus,
  depositStatus,
  depositAmount,
}: MoveInConditionReportInput) {
  return tenancyStatus === 'ACTIVE' && isDepositSatisfied({ depositStatus, depositAmount });
}

export function getRentPaymentStatusForTenancyLifecycle({
  paymentStatus,
  dueDate,
  tenancyStatus,
  terminatedAt,
}: RentPaymentLifecycleInput) {
  if (
    tenancyStatus !== 'TERMINATED' ||
    !terminatedAt ||
    (paymentStatus !== 'PENDING' && paymentStatus !== 'LATE')
  ) {
    return paymentStatus;
  }

  const terminationDate =
    terminatedAt instanceof Date ? terminatedAt : new Date(terminatedAt);

  return dueDate.getTime() >= startOfNextMalaysiaDayUtcDate(terminationDate).getTime()
    ? 'WAIVED'
    : paymentStatus;
}

type UnstartedTenancyCancellationInput = {
  tenancyStatus: string;
  depositStatus?: string | null;
  depositAmount?: DepositAmountLike;
  agreementStatus?: string | null;
};

/**
 * Whether an invitation or a not-yet-active tenancy may be cancelled (by the
 * landlord) or withdrawn (by the tenant). Returns the reason it may not, or
 * null when it may. Once money has changed hands or the tenant has signed,
 * the tenancy has to run its course instead of being deleted.
 */
export function getUnstartedTenancyCancellationBlocker({
  tenancyStatus,
  depositStatus,
  depositAmount,
  agreementStatus,
}: UnstartedTenancyCancellationInput): string | null {
  if (tenancyStatus !== 'INVITED' && tenancyStatus !== 'PENDING') {
    return 'Only invitations and tenancies that have not started can be cancelled.';
  }
  if (
    !isZeroDeposit(depositAmount) &&
    (depositStatus === 'UNDER_REVIEW' || depositStatus === 'PAID')
  ) {
    return 'The tenant has already submitted the security deposit, so this tenancy can no longer be cancelled.';
  }
  if (agreementStatus === 'PENDING_SIGNATURE_PROOF' || agreementStatus === 'SIGNED') {
    return 'The tenant has already signed the agreement, so this tenancy can no longer be cancelled.';
  }
  return null;
}

// Invitations with no response are cleared after this many days.
export const INVITATION_EXPIRY_DAYS = 30;

// Unstarted PENDING tenancies with no deposit submitted and no signature are cleared after this many days.
export const PENDING_TENANCY_EXPIRY_DAYS = 60;
