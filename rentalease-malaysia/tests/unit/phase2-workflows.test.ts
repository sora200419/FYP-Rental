import { describe, expect, it } from 'vitest';
import {
  canCreateMoveInConditionReport,
  getTenancyStatusAfterAgreementSignatureApproval,
  getUnstartedTenancyCancellationBlocker,
  isDepositSatisfied,
  isZeroDeposit,
} from '../../src/lib/tenancyLifecycle';
import { getTenancyStep } from '../../src/lib/uiRedesign';
import {
  canLandlordReviseDeduction,
  getDepositSettlementEntry,
  getRefundStatusAfterDeductionRevision,
} from '../../src/lib/depositSettlementWorkflow';
import {
  formatMalaysianIcInput,
  isValidMalaysianIc,
} from '../../src/lib/icRedaction';
import {
  canDeleteConditionPhoto,
  canDeleteConditionReport,
  canEditConditionChecklist,
  canUploadConditionPhoto,
} from '../../src/lib/conditionReportWorkflow';
import {
  depositProofFileHref,
  isPdfAssetUrl,
  paymentProofFileHref,
  refundProofFileHref,
} from '../../src/lib/privateFiles';

describe('zero-deposit lifecycle helpers', () => {
  it('treats 0 and string "0.00" as zero deposit', () => {
    expect(isZeroDeposit(0)).toBe(true);
    expect(isZeroDeposit('0.00')).toBe(true);
    expect(isZeroDeposit({ toString: () => '0' })).toBe(true);
    expect(isZeroDeposit(1500)).toBe(false);
    expect(isZeroDeposit(null)).toBe(false);
  });

  it('satisfies deposit when PAID or zero deposit', () => {
    expect(isDepositSatisfied({ depositStatus: 'PENDING', depositAmount: 0 })).toBe(true);
    expect(isDepositSatisfied({ depositStatus: 'PAID', depositAmount: 1000 })).toBe(true);
    expect(isDepositSatisfied({ depositStatus: 'PENDING', depositAmount: 1000 })).toBe(false);
    expect(isDepositSatisfied({ depositStatus: 'UNDER_REVIEW', depositAmount: 1000 })).toBe(false);
  });

  it('activates tenancy on signature approval when zero deposit', () => {
    expect(
      getTenancyStatusAfterAgreementSignatureApproval({
        currentTenancyStatus: 'PENDING',
        depositStatus: 'PENDING',
        depositAmount: 0,
      }),
    ).toBe('ACTIVE');

    expect(
      getTenancyStatusAfterAgreementSignatureApproval({
        currentTenancyStatus: 'PENDING',
        depositStatus: 'PENDING',
        depositAmount: 1200,
      }),
    ).toBe('PENDING');

    expect(
      getTenancyStatusAfterAgreementSignatureApproval({
        currentTenancyStatus: 'TERMINATED',
        depositStatus: 'PENDING',
        depositAmount: 0,
      }),
    ).toBe('TERMINATED');
  });

  it('allows move-in condition reports for active zero-deposit tenancies', () => {
    expect(
      canCreateMoveInConditionReport({
        tenancyStatus: 'ACTIVE',
        depositStatus: 'PENDING',
        depositAmount: 0,
      }),
    ).toBe(true);
    expect(
      canCreateMoveInConditionReport({
        tenancyStatus: 'ACTIVE',
        depositStatus: 'PENDING',
        depositAmount: 500,
      }),
    ).toBe(false);
  });

  it('does not block cancellation solely on deposit status for zero-deposit tenancies', () => {
    expect(
      getUnstartedTenancyCancellationBlocker({
        tenancyStatus: 'PENDING',
        depositStatus: 'UNDER_REVIEW',
        depositAmount: 0,
        agreementStatus: 'DRAFT',
      }),
    ).toBeNull();

    expect(
      getUnstartedTenancyCancellationBlocker({
        tenancyStatus: 'PENDING',
        depositStatus: 'UNDER_REVIEW',
        depositAmount: 1000,
        agreementStatus: 'DRAFT',
      }),
    ).toContain('security deposit');
  });

  it('skips the deposit step in tenancy timeline when depositAmount is 0', () => {
    expect(getTenancyStep('PENDING', 'SIGNED', 'PENDING', 0)).toBe(3);
    expect(getTenancyStep('ACTIVE', 'SIGNED', 'PENDING', 0)).toBe(4);
    expect(getTenancyStep('PENDING', 'SIGNED', 'PENDING', 1500)).toBe(2);
  });

  it('hides deposit settlement entry for zero-deposit or active tenancies', () => {
    expect(
      getDepositSettlementEntry({
        role: 'LANDLORD',
        acknowledgedMoveOut: true,
        depositAmount: 0,
        tenancyStatus: 'TERMINATED',
      }),
    ).toBeNull();

    expect(
      getDepositSettlementEntry({
        role: 'LANDLORD',
        acknowledgedMoveOut: true,
        depositAmount: 1000,
        tenancyStatus: 'ACTIVE',
      }),
    ).toBeNull();

    expect(
      getDepositSettlementEntry({
        role: 'LANDLORD',
        acknowledgedMoveOut: true,
        depositAmount: 1000,
        tenancyStatus: 'TERMINATED',
      }),
    )?.toMatchObject({ label: 'Start Deposit Settlement' });
  });
});

describe('Malaysian IC validation and formatting helpers', () => {
  it('validates leap-year dates and PB state/country codes', () => {
    expect(isValidMalaysianIc('000229-14-1234')).toBe(true);
    expect(isValidMalaysianIc('010229-14-1234')).toBe(false);
    expect(isValidMalaysianIc('950515-00-1234')).toBe(false);
    expect(isValidMalaysianIc('950515-10-1234')).toBe(true);
    expect(isValidMalaysianIc('950515-71-1234')).toBe(true);
    expect(isValidMalaysianIc('950515-99-1234')).toBe(true);
  });

  it('formats IC input with hyphens and adjusts cursor offset', () => {
    expect(formatMalaysianIcInput('950515101234', 12)).toEqual({
      formatted: '950515-10-1234',
      cursor: 14,
    });
    expect(formatMalaysianIcInput('95051510', 7)).toEqual({
      formatted: '950515-10',
      cursor: 8,
    });
  });
});

describe('condition report permission helpers', () => {
  it('restricts photo upload/delete by role, uploader, and status', () => {
    expect(
      canUploadConditionPhoto({ status: 'DRAFT', createdById: 'u1', currentUserId: 'u1' }),
    ).toBe(true);
    expect(
      canUploadConditionPhoto({ status: 'DRAFT', createdById: 'u1', currentUserId: 'u2' }),
    ).toBe(false);
    expect(
      canUploadConditionPhoto({ status: 'SUBMITTED', createdById: 'u1', currentUserId: 'u1' }),
    ).toBe(false);
    expect(
      canUploadConditionPhoto({ status: 'SUBMITTED', createdById: 'u1', currentUserId: 'u2' }),
    ).toBe(true);
    expect(
      canUploadConditionPhoto({ status: 'ACCEPTED', createdById: 'u1', currentUserId: 'u2' }),
    ).toBe(false);

    expect(
      canDeleteConditionPhoto({
        status: 'SUBMITTED',
        createdById: 'u1',
        uploadedById: 'u2',
        currentUserId: 'u2',
      }),
    ).toBe(true);
    expect(
      canDeleteConditionPhoto({
        status: 'SUBMITTED',
        createdById: 'u1',
        uploadedById: 'u1',
        currentUserId: 'u2',
      }),
    ).toBe(false);
  });

  it('restricts checklist editing and draft deletion', () => {
    expect(
      canEditConditionChecklist({
        type: 'MOVE_IN',
        status: 'DRAFT',
        createdById: 'u1',
        currentUserId: 'u1',
      }),
    ).toBe(true);
    expect(
      canEditConditionChecklist({
        type: 'INSPECTION',
        status: 'DRAFT',
        createdById: 'u1',
        currentUserId: 'u1',
      }),
    ).toBe(false);
    expect(
      canEditConditionChecklist({
        type: 'MOVE_OUT',
        status: 'CORRECTION_REQUESTED',
        createdById: 'u1',
        currentUserId: 'u2',
      }),
    ).toBe(false);

    expect(
      canDeleteConditionReport({ status: 'DRAFT', createdById: 'u1', currentUserId: 'u1' }),
    ).toBe(true);
    expect(
      canDeleteConditionReport({ status: 'SUBMITTED', createdById: 'u1', currentUserId: 'u1' }),
    ).toBe(false);
    expect(
      canDeleteConditionReport({ status: 'DRAFT', createdById: 'u1', currentUserId: 'u2' }),
    ).toBe(false);
  });
});

describe('deposit deduction revision helpers', () => {
  it('allows revising PROPOSED or DISPUTED deductions only', () => {
    expect(canLandlordReviseDeduction('PROPOSED')).toBe(true);
    expect(canLandlordReviseDeduction('DISPUTED')).toBe(true);
    expect(canLandlordReviseDeduction('ACCEPTED')).toBe(false);
    expect(canLandlordReviseDeduction('WITHDRAWN')).toBe(false);
  });

  it('moves disputed/in-review refunds back to IN_REVIEW after revision', () => {
    expect(getRefundStatusAfterDeductionRevision('PROPOSED')).toBe('PROPOSED');
    expect(getRefundStatusAfterDeductionRevision('DISPUTED')).toBe('IN_REVIEW');
    expect(getRefundStatusAfterDeductionRevision('IN_REVIEW')).toBe('IN_REVIEW');
  });
});

describe('private file href and PDF detection helpers', () => {
  it('encodes IDs into /api/files/* proxy paths', () => {
    expect(paymentProofFileHref('pay/1')).toBe('/api/files/payment-proofs/pay%2F1');
    expect(depositProofFileHref('dep 2')).toBe('/api/files/deposit-proofs/dep%202');
    expect(refundProofFileHref('ref?3')).toBe('/api/files/refund-proofs/ref%3F3');
  });

  it('detects PDF URLs with or without query strings', () => {
    expect(isPdfAssetUrl('https://res.cloudinary.com/demo/image/authenticated/abc.pdf')).toBe(true);
    expect(isPdfAssetUrl('https://res.cloudinary.com/demo/image/authenticated/abc.PDF?v=1')).toBe(true);
    expect(isPdfAssetUrl('https://res.cloudinary.com/demo/image/authenticated/abc.jpg')).toBe(false);
    expect(isPdfAssetUrl(null)).toBe(false);
  });
});
