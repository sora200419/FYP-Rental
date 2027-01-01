import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatRM, fromSen, sumMoney, toSen } from '@/lib/money';
import {
  formatCalendarDateUTC,
  formatDateMY,
  formatFileSize,
} from '@/lib/format';
import { getTenancyStep } from '@/lib/uiRedesign';
import { runAfterResponse } from '@/lib/runAfter';

describe('money helpers (integer-sen arithmetic)', () => {
  it('converts numbers, strings, Decimal-like objects, and invalid values to integer sen', () => {
    expect(toSen(19.99)).toBe(1999);
    expect(toSen('1250.55')).toBe(125055);
    expect(toSen({ toString: () => '350.10' })).toBe(35010);
    expect(toSen(null)).toBe(0);
    expect(toSen(undefined)).toBe(0);
    expect(toSen('')).toBe(0);
    expect(toSen(Number.NaN)).toBe(0);
    expect(toSen(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('converts sen back to ringgit safely', () => {
    expect(fromSen(1999)).toBe(19.99);
    expect(fromSen(0)).toBe(0);
    expect(fromSen(Number.NaN)).toBe(0);
  });

  it('sums decimal values without IEEE-754 floating-point drift', () => {
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(sumMoney([19.99, 0.01])).toBe(20);
    expect(
      sumMoney(['1200.10', { toString: () => '300.20' }, 0.05, null, undefined]),
    ).toBe(1500.35);
  });

  it('formats ringgit consistently with two decimal places', () => {
    expect(formatRM(0.1 + 0.2)).toBe('RM 0.30');
    expect(formatRM({ toString: () => '1800.5' })).toBe('RM 1,800.50');
    expect(formatRM(null)).toBe('RM 0.00');
  });
});

describe('date and file-size formatting helpers', () => {
  it('formats instant timestamps in Asia/Kuala_Lumpur across UTC midnight boundaries', () => {
    // 2026-05-31 18:30 UTC is 2026-06-01 02:30 MYT (+08:00).
    expect(formatDateMY('2026-05-31T18:30:00.000Z', 'en')).toBe('1 June 2026');
  });

  it('formats UTC-midnight calendar dates in UTC regardless of host timezone', () => {
    // Under America/Los_Angeles (UTC-8), midnight UTC would shift to Feb 28 if not pinned to UTC.
    expect(formatCalendarDateUTC('2026-03-01T00:00:00.000Z', 'en')).toBe('1 March 2026');
    expect(
      formatCalendarDateUTC('2026-03-01T00:00:00.000Z', 'en', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    ).toBe('1 Mar 2026');
  });

  it('formats file sizes across bytes, KB, and MB', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});

describe('getTenancyStep timeline progression', () => {
  it('preserves 4-argument backward compatibility', () => {
    expect(getTenancyStep('INVITED', null, 'PENDING', 1500)).toBe(0);
    expect(getTenancyStep('PENDING', 'DRAFT', 'PENDING', 1500)).toBe(1);
    expect(getTenancyStep('PENDING', 'SIGNED', 'PENDING', 1500)).toBe(2);
    expect(getTenancyStep('PENDING', 'SIGNED', 'PAID', 1500)).toBe(3);
    expect(getTenancyStep('ACTIVE', 'SIGNED', 'PAID', 1500)).toBe(4);
  });

  it('keeps Condition step reachable on ACTIVE tenancies without a move-in report', () => {
    expect(
      getTenancyStep('ACTIVE', 'SIGNED', 'PAID', 1500, { hasMoveInReport: false }),
    ).toBe(3);
    expect(
      getTenancyStep('ACTIVE', 'SIGNED', 'PAID', 1500, { hasMoveInReport: true }),
    ).toBe(4);
    expect(
      getTenancyStep('ACTIVE', 'SIGNED', 'PENDING', 0, { hasMoveInReport: false }),
    ).toBe(3);
    expect(
      getTenancyStep('ACTIVE', 'SIGNED', 'PENDING', 0, { hasMoveInReport: true }),
    ).toBe(4);
  });
});

describe('runAfterResponse fallback outside Next.js request scope', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('executes async tasks safely when called outside a request scope', async () => {
    const fn = vi.fn().mockResolvedValue('done');
    expect(() => runAfterResponse(fn, 'test-ok')).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('catches and logs task rejections without crashing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = new Error('smtp offline');
    expect(() =>
      runAfterResponse(async () => {
        throw boom;
      }, 'test-fail'),
    ).not.toThrow();

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(errorSpy).toHaveBeenCalledWith('[test-fail] failed:', boom);
  });
});
