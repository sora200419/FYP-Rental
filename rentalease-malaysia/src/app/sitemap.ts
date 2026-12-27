import type { MetadataRoute } from 'next';

function getSiteOrigin(): string {
  const raw = process.env.NEXTAUTH_URL?.trim() || 'https://fyp-rental.vercel.app';
  return raw.replace(/\/+$/, '');
}

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getSiteOrigin();
  const lastModified = new Date();
  return [
    { url: `${origin}/`, lastModified, changeFrequency: 'weekly', priority: 1 },
    { url: `${origin}/verify`, lastModified, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${origin}/privacy`, lastModified, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${origin}/terms`, lastModified, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${origin}/login`, lastModified, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${origin}/register`, lastModified, changeFrequency: 'monthly', priority: 0.6 },
  ];
}
