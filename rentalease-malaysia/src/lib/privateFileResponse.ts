import { NextResponse } from 'next/server';

const ALLOWED_CLOUDINARY_HOSTS = new Set([
  'api.cloudinary.com',
  'res.cloudinary.com',
]);

const ALLOWED_INLINE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

// Redirect to a signed file link without letting browsers or proxies cache the
// redirect (the link expires) or leak it in a Referer header.
export function privateRedirect(url: string): NextResponse {
  const response = NextResponse.redirect(url, 302);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

// Stream a private Cloudinary asset through our origin so it satisfies img-src
// 'self' CSP and never exposes the underlying signed Cloudinary URL.
export async function proxyPrivateAsset(url: string): Promise<NextResponse> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json({ error: 'Invalid asset URL' }, { status: 502 });
  }

  if (
    parsed.protocol !== 'https:' ||
    !ALLOWED_CLOUDINARY_HOSTS.has(parsed.hostname)
  ) {
    return NextResponse.json({ error: 'Invalid asset origin' }, { status: 502 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(parsed.toString(), { cache: 'no-store' });
  } catch {
    return NextResponse.json(
      { error: 'Failed to retrieve file' },
      { status: 502 },
    );
  }

  if (!upstream.ok || !upstream.body) {
    return NextResponse.json(
      { error: 'Failed to retrieve file' },
      { status: 502 },
    );
  }

  const rawType = (upstream.headers.get('content-type') ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const normalizedType = rawType === 'image/jpg' ? 'image/jpeg' : rawType;
  const isInlineAllowed = ALLOWED_INLINE_MIME_TYPES.has(normalizedType);

  const headers = new Headers();
  headers.set(
    'Content-Type',
    isInlineAllowed ? normalizedType : 'application/octet-stream',
  );
  headers.set(
    'Content-Disposition',
    isInlineAllowed ? 'inline' : 'attachment',
  );
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');

  const contentLength = upstream.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }

  return new NextResponse(upstream.body, { status: 200, headers });
}
