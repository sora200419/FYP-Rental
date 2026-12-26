/**
 * Extracts the client IP address from Web Headers or a plain header record.
 * Prefers platform-set single-value / edge headers over generic x-forwarded-for.
 */
function readHeader(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  if (typeof (headers as Headers).get === 'function') {
    const val = (headers as Headers).get(name);
    return val ?? undefined;
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const target = name.toLowerCase();
  for (const key of Object.keys(record)) {
    if (key.toLowerCase() === target) {
      const val = record[key];
      return Array.isArray(val) ? val[0] : val;
    }
  }
  return undefined;
}

function firstIp(value: string | undefined): string | null {
  if (!value) return null;
  const first = value.split(',')[0]?.trim();
  return first ? first : null;
}

export function extractClientIp(
  headers: Headers | Record<string, string | string[] | undefined>,
): string | null {
  return (
    firstIp(readHeader(headers, 'x-vercel-forwarded-for')) ??
    firstIp(readHeader(headers, 'cf-connecting-ip')) ??
    firstIp(readHeader(headers, 'x-real-ip')) ??
    firstIp(readHeader(headers, 'x-forwarded-for')) ??
    null
  );
}
