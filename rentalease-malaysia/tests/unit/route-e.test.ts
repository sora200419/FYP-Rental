import { describe, expect, it } from 'vitest';
import { scrubSensitiveText, scrubSentryEvent } from '@/lib/observability';
import { resolveRequestLanguage } from '@/lib/langCookie';

describe('observability scrubbing (PDPA 2010)', () => {
  it('redacts dashed and plain 12-digit Malaysian IC numbers', () => {
    const input = 'Owner IC 900101-14-5678 and co-tenant 920304105432 verified';
    expect(scrubSensitiveText(input)).toBe(
      'Owner IC [REDACTED_IC] and co-tenant [REDACTED_IC] verified',
    );
  });

  it('redacts Bearer tokens and sensitive query parameters', () => {
    const input =
      'Auth Bearer eyJhbGciOiJIUzI1NiJ9.abc-123 failed on /reset?token=secret123&password=pw1&secret=s9&ok=1';
    expect(scrubSensitiveText(input)).toBe(
      'Auth Bearer [REDACTED] failed on /reset?token=[REDACTED]&password=[REDACTED]&secret=[REDACTED]&ok=1',
    );
  });

  it('scrubs message, exception values, breadcrumbs, URL, and sensitive headers', () => {
    const event = {
      message: 'Failed for 900101-14-5678',
      exception: {
        values: [{ value: 'Upstream Bearer tok_xyz_123 rejected' }],
      },
      breadcrumbs: [{ message: 'Navigated to /verify-email?token=abc999' }],
      request: {
        url: 'https://fyp-rental.vercel.app/api/verify-email?token=xyz789',
        headers: {
          authorization: 'Bearer secret',
          Authorization: 'Bearer secret2',
          cookie: 'next-auth.session-token=secret',
          Cookie: 're_lang=ms',
          'user-agent': 'Playwright',
        },
      },
    };

    const scrubbed = scrubSentryEvent(event);
    expect(scrubbed.message).toBe('Failed for [REDACTED_IC]');
    expect(scrubbed.exception.values[0].value).toBe('Upstream Bearer [REDACTED] rejected');
    expect(scrubbed.breadcrumbs[0].message).toBe('Navigated to /verify-email?token=[REDACTED]');
    expect(scrubbed.request.url).toBe('https://fyp-rental.vercel.app/api/verify-email?token=[REDACTED]');
    expect(scrubbed.request.headers.authorization).toBeUndefined();
    expect(scrubbed.request.headers.Authorization).toBeUndefined();
    expect(scrubbed.request.headers.cookie).toBeUndefined();
    expect(scrubbed.request.headers.Cookie).toBeUndefined();
    expect(scrubbed.request.headers['user-agent']).toBe('Playwright');
  });
});

describe('resolveRequestLanguage', () => {
  it('prefers authenticated session language over cookie', () => {
    expect(resolveRequestLanguage('en', 'ms')).toBe('en');
    expect(resolveRequestLanguage('ms', 'en')).toBe('ms');
  });

  it('falls back to cookie when session language is absent', () => {
    expect(resolveRequestLanguage(null, 'ms')).toBe('ms');
    expect(resolveRequestLanguage(undefined, 'ms')).toBe('ms');
    expect(resolveRequestLanguage(null, 'en')).toBe('en');
  });

  it('defaults to English for missing or unsupported values', () => {
    expect(resolveRequestLanguage(null, null)).toBe('en');
    expect(resolveRequestLanguage(undefined, 'zh')).toBe('en');
  });
});
