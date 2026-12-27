import type { MetadataRoute } from 'next';

function getSiteOrigin(): string {
  const raw = process.env.NEXTAUTH_URL?.trim() || 'https://fyp-rental.vercel.app';
  return raw.replace(/\/+$/, '');
}

export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/verify', '/login', '/register'],
        disallow: ['/dashboard/', '/api/', '/reset-password'],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
