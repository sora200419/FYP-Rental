import { cache } from 'react';
import { getServerSession } from 'next-auth';
import { authOptions } from './auth';
import { prisma } from './prisma';

/**
 * Per-request deduplicated NextAuth session lookup for React Server Components.
 * Prevents layout.tsx and nested page.tsx from firing duplicate JWT/User DB reads.
 */
export const getCachedSession = cache(() => getServerSession(authOptions));

/**
 * Per-request deduplicated user verification status lookup shared between
 * (dashboard)/layout.tsx and dashboard pages.
 */
export const getCachedLayoutUser = cache(async (userId: string) =>
  prisma.user.findUnique({
    where: { id: userId },
    select: {
      isVerified: true,
      emailVerifiedAt: true,
      kycSubmission: { select: { status: true, rejectedReason: true } },
    },
  }),
);
