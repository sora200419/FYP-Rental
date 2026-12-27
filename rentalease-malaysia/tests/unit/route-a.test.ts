import { describe, expect, it } from 'vitest';
import {
  calculateLateStampingPenalty,
  getStampingDeadlineInfo,
} from '@/lib/stampDuty';
import {
  formatRentMonthLabel,
  getRentOverdueDays,
  isRentDueInDays,
  shouldSendOverdueReminder,
} from '@/lib/rentReminders';
import {
  buildLandlordPaymentsCsv,
  escapeCsvCell,
} from '@/lib/paymentsCsv';
import { buildOnChainPayload, parseOnChainPayload } from '@/lib/blockchain';
import { sha256Text } from '@/lib/evidenceHash';

describe('Route A: LHDN stamping deadline & s.47A penalty', () => {
  it('computes 30-day deadline and penalty bands in Malaysia time', () => {
    // Signed on 2026-01-01 23:00 MYT (15:00 UTC)
    const signedAt = new Date('2026-01-01T15:00:00.000Z');

    const sevenDaysLeft = getStampingDeadlineInfo(
      signedAt,
      new Date('2026-01-24T04:00:00.000Z'), // 2026-01-24 MYT
    );
    expect(sevenDaysLeft.signedDateIso).toBe('2026-01-01');
    expect(sevenDaysLeft.deadlineIso).toBe('2026-01-31');
    expect(sevenDaysLeft.daysRemaining).toBe(7);
    expect(sevenDaysLeft.daysLate).toBe(0);
    expect(sevenDaysLeft.isOverdue).toBe(false);
    expect(sevenDaysLeft.penaltyBand).toBe('NONE');

    const dueToday = getStampingDeadlineInfo(
      signedAt,
      new Date('2026-01-31T14:00:00.000Z'),
    );
    expect(dueToday.daysRemaining).toBe(0);
    expect(dueToday.isOverdue).toBe(false);

    const oneDayLate = getStampingDeadlineInfo(
      signedAt,
      new Date('2026-02-01T00:30:00.000Z'), // 2026-02-01 MYT
    );
    expect(oneDayLate.daysRemaining).toBe(-1);
    expect(oneDayLate.daysLate).toBe(1);
    expect(oneDayLate.isOverdue).toBe(true);
    expect(oneDayLate.penaltyBand).toBe('1_TO_90_DAYS');

    const over90DaysLate = getStampingDeadlineInfo(
      signedAt,
      new Date('2026-05-05T02:00:00.000Z'),
    );
    expect(over90DaysLate.penaltyBand).toBe('OVER_90_DAYS');
  });

  it('computes s.47A late stamping penalties accurately', () => {
    expect(calculateLateStampingPenalty(200, 0)).toBe(0);
    expect(calculateLateStampingPenalty(200, 15)).toBe(50); // max(50, 20)
    expect(calculateLateStampingPenalty(800, 45)).toBe(80); // max(50, 80)
    expect(calculateLateStampingPenalty(200, 91)).toBe(100); // max(100, 40)
    expect(calculateLateStampingPenalty(800, 120)).toBe(160); // max(100, 160)
  });
});

describe('Route A: rent reminder scheduling helpers', () => {
  it('checks due-in-3-days and overdue days respecting grace period', () => {
    const dueDate = new Date('2026-05-01T00:00:00.000Z');
    const threeDaysBefore = new Date('2026-04-28T01:00:00.000Z'); // 2026-04-28 MYT
    expect(isRentDueInDays(dueDate, 3, threeDaysBefore)).toBe(true);
    expect(isRentDueInDays(dueDate, 2, threeDaysBefore)).toBe(false);

    // Grace period 3 days -> deadline 2026-05-04 MYT
    expect(
      getRentOverdueDays(dueDate, 3, new Date('2026-05-04T10:00:00.000Z')),
    ).toBe(0);
    expect(
      getRentOverdueDays(dueDate, 3, new Date('2026-05-05T01:00:00.000Z')),
    ).toBe(1);
    expect(
      getRentOverdueDays(dueDate, 3, new Date('2026-05-11T01:00:00.000Z')),
    ).toBe(7);

    expect(shouldSendOverdueReminder(1)).toBe(true);
    expect(shouldSendOverdueReminder(7)).toBe(true);
    expect(shouldSendOverdueReminder(14)).toBe(true);
    expect(shouldSendOverdueReminder(2)).toBe(false);
    expect(shouldSendOverdueReminder(0)).toBe(false);
  });

  it('formats rent month label from UTC calendar date', () => {
    expect(formatRentMonthLabel(new Date('2026-01-01T00:00:00.000Z'))).toBe('January 2026');
    expect(formatRentMonthLabel(new Date('2026-12-01T00:00:00.000Z'))).toBe('December 2026');
  });
});

describe('Route A: landlord CSV tax export helpers', () => {
  it('neutralizes formula injection and escapes quotes/commas', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(escapeCsvCell('-1+2')).toBe("'-1+2");
    expect(escapeCsvCell('@HYPERLINK("http://evil")')).toBe(`"'@HYPERLINK(""http://evil"")"`);
    expect(escapeCsvCell('Unit A, "Block 1"')).toBe('"Unit A, ""Block 1"""');
    expect(escapeCsvCell(1800)).toBe('1800');
  });

  it('builds a UTF-8 BOM CSV with accurate summary totals', () => {
    const csv = buildLandlordPaymentsCsv(
      [
        {
          taxYear: '2026',
          receiptCode: 'RE-RCP-00000001',
          dueDateIso: '2026-01-01',
          paidDateIso: '2026-01-02',
          propertyAddress: 'Unit A, KL',
          roomLabel: 'Master Room',
          tenantName: '=EvilTenant',
          leaseType: 'INDIVIDUAL',
          status: 'PAID',
          monthlyRent: 1800,
          collectedAmount: 1800,
        },
        {
          taxYear: '2026',
          receiptCode: '',
          dueDateIso: '2026-02-01',
          paidDateIso: null,
          propertyAddress: 'Unit A, KL',
          roomLabel: 'Master Room',
          tenantName: 'Siti',
          leaseType: 'INDIVIDUAL',
          status: 'PENDING',
          monthlyRent: 1800,
          collectedAmount: 0,
        },
        {
          taxYear: '2026',
          receiptCode: '',
          dueDateIso: '2026-03-01',
          paidDateIso: null,
          propertyAddress: 'Unit A, KL',
          roomLabel: 'Master Room',
          tenantName: 'Siti',
          leaseType: 'INDIVIDUAL',
          status: 'WAIVED',
          monthlyRent: 900,
          collectedAmount: 0,
        },
      ],
      { yearLabel: '2026', generatedAtIso: '2026-12-27T00:00:00.000Z' },
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=EvilTenant");
    expect(csv).toContain('"Unit A, KL"');
    expect(csv).toContain('Total Collected (PAID),,,,,,,,,,1800.00');
    expect(csv).toContain('Total Pending / Overdue / Under Review,,,,,,,,,1800.00,');
    expect(csv).toContain('Total Waived,,,,,,,,,900.00,');
  });
});

describe('Route A: STAMP_CERTIFICATE blockchain payload support', () => {
  it('encodes and decodes STAMP_CERTIFICATE payloads cleanly', () => {
    const hash = sha256Text('stamp-cert-pdf');
    const built = buildOnChainPayload(hash, 'STAMP_CERTIFICATE');
    expect(built.prefix).toBe('RentalEase:v1:STAMP_CERTIFICATE:sha256:');
    expect(parseOnChainPayload(built.message)).toEqual({
      recordType: 'STAMP_CERTIFICATE',
      hash,
    });
  });
});
