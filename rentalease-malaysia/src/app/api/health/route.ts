import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * GET /api/health
 * Lightweight readiness/liveness probe for uptime monitoring and deploy checks.
 * Reports database reachability + boolean-only integration configuration flags
 * without ever exposing environment values, URLs, credentials, or raw errors.
 */
export async function GET() {
  const start = Date.now();
  let dbStatus: 'ok' | 'error' = 'ok';
  let latencyMs = 0;

  try {
    await prisma.$queryRaw`SELECT 1`;
    latencyMs = Date.now() - start;
  } catch (error) {
    latencyMs = Date.now() - start;
    dbStatus = 'error';
    console.error('[health] Database probe failed:', error instanceof Error ? error.name : 'UnknownError');
  }

  const healthy = dbStatus === 'ok';

  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        database: {
          status: dbStatus,
          latencyMs,
        },
      },
      integrations: {
        aiConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
        cloudinaryConfigured: Boolean(
          process.env.CLOUDINARY_CLOUD_NAME &&
            process.env.CLOUDINARY_API_KEY &&
            process.env.CLOUDINARY_API_SECRET,
        ),
        redisConfigured: Boolean(
          process.env.UPSTASH_REDIS_REST_URL &&
            process.env.UPSTASH_REDIS_REST_TOKEN,
        ),
        emailConfigured: Boolean(process.env.RESEND_API_KEY),
        sepoliaConfigured: Boolean(
          process.env.SEPOLIA_RPC_URL && process.env.BLOCKCHAIN_PRIVATE_KEY,
        ),
        cronSecretConfigured: Boolean(process.env.CRON_SECRET),
        sentryConfigured: Boolean(
          process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
        ),
      },
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
