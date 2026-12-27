// Shared observability & PDPA 2010 log/event scrubbing helpers.
// Safe to import in client, server, and edge runtimes.

const MALAYSIAN_IC_RE = /\b\d{6}-?\d{2}-?\d{4}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const PASSWORD_PARAM_RE = /([?&](?:password|token|secret)=)[^&\s]+/gi;

export function scrubSensitiveText(input: string): string {
  return input
    .replace(MALAYSIAN_IC_RE, '[REDACTED_IC]')
    .replace(BEARER_RE, 'Bearer [REDACTED]')
    .replace(PASSWORD_PARAM_RE, '$1[REDACTED]');
}

interface ScrubbableEvent {
  message?: string;
  exception?: {
    values?: Array<{ value?: string }>;
  };
  breadcrumbs?: Array<{ message?: string }>;
  request?: {
    headers?: Record<string, string>;
    url?: string;
  };
}

export function scrubSentryEvent<T extends ScrubbableEvent>(event: T): T {
  if (typeof event.message === 'string') {
    event.message = scrubSensitiveText(event.message);
  }
  if (Array.isArray(event.exception?.values)) {
    for (const ex of event.exception.values) {
      if (typeof ex.value === 'string') {
        ex.value = scrubSensitiveText(ex.value);
      }
    }
  }
  if (Array.isArray(event.breadcrumbs)) {
    for (const bc of event.breadcrumbs) {
      if (typeof bc.message === 'string') {
        bc.message = scrubSensitiveText(bc.message);
      }
    }
  }
  if (typeof event.request?.url === 'string') {
    event.request.url = scrubSensitiveText(event.request.url);
  }
  if (event.request?.headers) {
    delete event.request.headers.authorization;
    delete event.request.headers.Authorization;
    delete event.request.headers.cookie;
    delete event.request.headers.Cookie;
  }
  return event;
}
