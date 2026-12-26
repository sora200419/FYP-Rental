import { describe, expect, it } from 'vitest';
import {
  buildPageHref,
  buildPaginationMeta,
  parseLimitParam,
  parsePageParam,
} from '@/lib/pagination';

describe('Phase 4: Pagination Helpers', () => {
  it('parses page parameters safely and clamps bounds', () => {
    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam(null)).toBe(1);
    expect(parsePageParam('')).toBe(1);
    expect(parsePageParam('abc')).toBe(1);
    expect(parsePageParam('0')).toBe(1);
    expect(parsePageParam('-5')).toBe(1);
    expect(parsePageParam('3')).toBe(3);
    expect(parsePageParam('99999')).toBe(10000);
    expect(parsePageParam('50', 10)).toBe(10);
  });

  it('parses limit parameters safely with default and max clamps', () => {
    expect(parseLimitParam(null)).toBe(20);
    expect(parseLimitParam('invalid', 15, 50)).toBe(15);
    expect(parseLimitParam('-1', 15, 50)).toBe(15);
    expect(parseLimitParam('0', 15, 50)).toBe(15);
    expect(parseLimitParam('25', 15, 50)).toBe(25);
    expect(parseLimitParam('500', 15, 50)).toBe(50);
  });

  it('builds pagination metadata and clamps page to totalPages', () => {
    expect(buildPaginationMeta({ total: 0, page: 1, pageSize: 20 })).toEqual({
      page: 1,
      pageSize: 20,
      total: 0,
      totalPages: 1,
      hasPrev: false,
      hasNext: false,
      skip: 0,
    });

    expect(buildPaginationMeta({ total: 45, page: 2, pageSize: 20 })).toEqual({
      page: 2,
      pageSize: 20,
      total: 45,
      totalPages: 3,
      hasPrev: true,
      hasNext: true,
      skip: 20,
    });

    expect(buildPaginationMeta({ total: 45, page: 99, pageSize: 20 })).toEqual({
      page: 3,
      pageSize: 20,
      total: 45,
      totalPages: 3,
      hasPrev: true,
      hasNext: false,
      skip: 40,
    });
  });

  it('builds page hrefs preserving active non-empty filters and overriding page', () => {
    expect(
      buildPageHref(
        '/dashboard/admin/users',
        { q: 'ahmad', role: 'LANDLORD', status: '', page: '1', empty: null },
        3,
      ),
    ).toBe('/dashboard/admin/users?q=ahmad&role=LANDLORD&page=3');

    expect(buildPageHref('/dashboard/admin/kyc', {}, 2)).toBe(
      '/dashboard/admin/kyc?page=2',
    );
  });
});
