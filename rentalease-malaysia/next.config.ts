import type { NextConfig } from 'next';

// Scope next/image to our specific Cloudinary account. Leaving the pathname
// unscoped would render any res.cloudinary.com URL — broadening the
// SSRF/image-loader surface if a stored URL is ever attacker-controlled
// (e.g. an admin pastes a malicious link, or a future feature accepts URLs).
// Falls back to '/**' if the env var is missing at build time so dev doesn't
// silently break — but production builds should always have it set.
const cloudinaryCloud = process.env.CLOUDINARY_CLOUD_NAME;
const cloudinaryPathname = cloudinaryCloud ? `/${cloudinaryCloud}/**` : '/**';

const isDev = process.env.NODE_ENV !== 'production';
const contentSecurityPolicy = [
  "default-src 'self';",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''};`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;",
  "font-src 'self' https://fonts.gstatic.com data:;",
  "img-src 'self' https://res.cloudinary.com blob: data:;",
  "media-src 'self' blob:;",
  "connect-src 'self' https://res.cloudinary.com;",
  "frame-ancestors 'none';",
  "base-uri 'self';",
  "form-action 'self';",
  "object-src 'none'",
].join(' ');

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['@prisma/client', 'prisma'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: cloudinaryPathname,
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(), geolocation=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
      {
        source: '/reset-password',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
    ];
  },
};

export default nextConfig;
