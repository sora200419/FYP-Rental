import { describe, expect, it } from 'vitest';
import { extractClientIp } from '../../src/lib/requestIp';
import { buildPdfContentDisposition } from '../../src/lib/pdf/filename';
import {
  addCalendarDaysIso,
  hasCalendarDatePassedInMalaysia,
  isPaymentOverdueInMalaysia,
  malaysiaTodayIso,
  startOfNextMalaysiaDayUtcDate,
} from '../../src/lib/malaysiaTime';
import { buildRentScheduleEntries } from '../../src/lib/payments';
import {
  isValidMalaysianIcParts,
  redactIcNumbers,
  stripIcPlaceholders,
} from '../../src/lib/icRedaction';

describe('extractClientIp', () => {
  it('prefers trusted platform headers over x-forwarded-for', () => {
    const headers = new Headers({
      'x-forwarded-for': '203.0.113.9, 10.0.0.1',
      'x-real-ip': '198.51.100.2',
      'cf-connecting-ip': '192.0.2.3',
      'x-vercel-forwarded-for': '198.51.100.77, 10.0.0.2',
    });
    expect(extractClientIp(headers)).toBe('198.51.100.77');

    headers.delete('x-vercel-forwarded-for');
    expect(extractClientIp(headers)).toBe('192.0.2.3');

    headers.delete('cf-connecting-ip');
    expect(extractClientIp(headers)).toBe('198.51.100.2');

    headers.delete('x-real-ip');
    expect(extractClientIp(headers)).toBe('203.0.113.9');
  });

  it('supports plain header records including string arrays', () => {
    expect(
      extractClientIp({ 'X-Forwarded-For': ['203.0.113.5, 10.0.0.1'] }),
    ).toBe('203.0.113.5');
    expect(extractClientIp({})).toBeNull();
  });
});

describe('buildPdfContentDisposition', () => {
  it('produces strictly printable ASCII headers for Unicode and slash names', () => {
    const samples = [
      '陈小明',
      'அருண் குமார்',
      'Rajan A/L Subramaniam',
      'Bad"; name\r\nInjected: 1',
      '   ',
    ];
    for (const sample of samples) {
      const header = buildPdfContentDisposition(sample);
      expect(header).toMatch(/^attachment; filename="tenancy-agreement-[A-Za-z0-9._-]+\.pdf"; filename\*=UTF-8''/);
      for (let i = 0; i < header.length; i += 1) {
        expect(header.charCodeAt(i)).toBeGreaterThanOrEqual(0x20);
        expect(header.charCodeAt(i)).toBeLessThanOrEqual(0x7e);
      }
      expect(header).not.toMatch(/[\r\n]/);
    }
    expect(buildPdfContentDisposition('陈小明')).toContain(
      encodeURIComponent('tenancy-agreement-陈小明.pdf'),
    );
    expect(buildPdfContentDisposition('Rajan A/L Subramaniam')).toContain(
      'filename="tenancy-agreement-Rajan-A-L-Subramaniam.pdf"',
    );
  });
});

describe('malaysiaTime', () => {
  it('resolves Malaysia calendar date accurately across UTC midnight', () => {
    // 2026-12-31T16:01:00Z == 2027-01-01 00:01 AM MYT
    expect(malaysiaTodayIso(new Date('2026-12-31T16:01:00.000Z'))).toBe('2027-01-01');
    // 2026-12-31T15:59:00Z == 2026-12-31 23:59 PM MYT
    expect(malaysiaTodayIso(new Date('2026-12-31T15:59:00.000Z'))).toBe('2026-12-31');
    expect(addCalendarDaysIso('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('does not expire a tenancy early on its final calendar day in Malaysia', () => {
    const endDate = new Date('2026-12-31T00:00:00.000Z');
    // 08:01 AM MYT on Dec 31 — still active!
    expect(hasCalendarDatePassedInMalaysia(endDate, new Date('2026-12-31T00:01:00.000Z'))).toBe(false);
    // 00:01 AM MYT on Jan 1 — now expired!
    expect(hasCalendarDatePassedInMalaysia(endDate, new Date('2026-12-31T16:01:00.000Z'))).toBe(true);
  });

  it('applies gracePeriodDays and Malaysia day boundary for overdue checks', () => {
    const dueDate = new Date('2026-06-05T00:00:00.000Z');
    // Due day 08:01 AM MYT — not overdue
    expect(isPaymentOverdueInMalaysia(dueDate, 0, new Date('2026-06-05T00:01:00.000Z'))).toBe(false);
    // Next day 00:01 AM MYT with 0 grace — overdue
    expect(isPaymentOverdueInMalaysia(dueDate, 0, new Date('2026-06-05T16:01:00.000Z'))).toBe(true);
    // With 3 grace days, still ok on June 8 MYT, overdue on June 9 MYT
    expect(isPaymentOverdueInMalaysia(dueDate, 3, new Date('2026-06-08T15:59:00.000Z'))).toBe(false);
    expect(isPaymentOverdueInMalaysia(dueDate, 3, new Date('2026-06-08T16:01:00.000Z'))).toBe(true);
  });

  it('computes start of next Malaysia day in UTC for termination rent waivers', () => {
    const nextDay = startOfNextMalaysiaDayUtcDate(new Date('2026-06-05T16:30:00.000Z')); // June 6 00:30 MYT
    expect(nextDay.toISOString()).toBe('2026-06-07T00:00:00.000Z');
  });
});

describe('buildRentScheduleEntries (UTC & edge cases)', () => {
  it('generates 12 payments for a 12-month lease ending on start + 1y - 1d', () => {
    const entries = buildRentScheduleEntries(
      't1',
      new Date('2027-01-01T00:00:00.000Z'),
      new Date('2027-12-31T00:00:00.000Z'),
      2000,
      1,
    );
    expect(entries).toHaveLength(12);
    expect(entries[0].dueDate.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(entries[11].dueDate.toISOString()).toBe('2027-12-01T00:00:00.000Z');
  });

  it('clamps rentDueDay = 0 safely and handles leap year February', () => {
    const zeroDay = buildRentScheduleEntries(
      't1',
      new Date('2026-01-01T00:00:00.000Z'),
      new Date('2026-03-31T00:00:00.000Z'),
      1000,
      0,
    );
    expect(zeroDay).toHaveLength(3);
    expect(zeroDay[0].dueDate.getUTCDate()).toBe(1);

    const leap = buildRentScheduleEntries(
      't1',
      new Date('2028-01-31T00:00:00.000Z'),
      new Date('2028-03-31T00:00:00.000Z'),
      1000,
      31,
    );
    expect(leap[1].dueDate.toISOString()).toBe('2028-02-29T00:00:00.000Z');
  });
});

describe('icRedaction hardening', () => {
  it('validates Malaysian IC month, day, and JPN state codes', () => {
    expect(isValidMalaysianIcParts('900101', '14')).toBe(true);
    expect(isValidMalaysianIcParts('950505', '10')).toBe(true);
    expect(isValidMalaysianIcParts('200101', '01')).toBe(true); // valid date/state
    expect(isValidMalaysianIcParts('202001', '01')).toBe(false); // month 20 (typical SSM prefix)
    expect(isValidMalaysianIcParts('114012', '34')).toBe(false); // month 40
    expect(isValidMalaysianIcParts('900231', '14')).toBe(false); // Feb 31
    expect(isValidMalaysianIcParts('900101', '17')).toBe(false); // invalid PB code
  });

  it('leaves SSM numbers (exemptValues), bank accounts, and +6011 phone numbers untouched', () => {
    const input =
      'SSM: 202001012345. Exempt: 200101012345. Bank: 114012345678. Phone: +601112345678. IC: 900101 14 5678. Alt: 950505/10/5432.';
    const { text, count, restore } = redactIcNumbers(input, {
      exemptValues: ['200101012345'],
    });
    expect(count).toBe(2);
    expect(text).toContain('SSM: 202001012345.');
    expect(text).toContain('Exempt: 200101012345.');
    expect(text).toContain('Bank: 114012345678.');
    expect(text).toContain('Phone: +601112345678.');
    expect(text).not.toContain('900101');
    expect(text).not.toContain('950505');
    expect(restore(text, 'full')).toContain('IC: 900101-14-5678.');
    expect(restore(text, 'full')).toContain('Alt: 950505-10-5432.');
  });

  it('strips spoofed IC placeholder tags from untrusted user text', () => {
    expect(stripIcPlaceholders('Inject [[IC_1]] and [[ IC_2 ]]')).toBe(
      'Inject [redacted-tag] and [redacted-tag]',
    );
  });
});
