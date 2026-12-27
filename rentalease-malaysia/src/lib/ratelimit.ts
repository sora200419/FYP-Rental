// src/lib/ratelimit.ts
// Upstash Redis-backed rate limiting for expensive endpoints and auth.
//
// Convention: keys passed to .limit() should be opaque, low-cardinality identifiers
// (email, IP, tenancyId, agreementId). For auth-style endpoints we compose
// `${email}:${ip}` so an attacker can't lock out a victim by hammering their email
// from a single attacker IP — see authorize() in lib/auth.ts.
import { randomUUID } from 'crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

// Agreement generation: 5 requests per tenancy per hour
export const agreementGenerateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '1 h'),
  prefix: 'rl:agreement:generate',
  analytics: true,
});

// AI assist: 10 requests per agreement per hour
export const agreementAssistLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '1 h'),
  prefix: 'rl:agreement:assist',
  analytics: true,
});

// AI term extraction: 10 requests per agreement per hour. Modelled on
// agreementAssistLimit because both call the AI model on the same content.
export const agreementExtractTermsLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '1 h'),
  prefix: 'rl:agreement:extract-terms',
  analytics: true,
});

// AI analysis refresh: 10 requests per agreement per hour. Each request makes
// two AI calls (analysis + Bahasa Malaysia translation).
export const agreementAnalysisLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '1 h'),
  prefix: 'rl:agreement:analysis',
  analytics: true,
});

// Login: 5 attempts per (email, IP) tuple per 15 minutes. Keying on both prevents
// an attacker from locking out a victim by spamming their email from one IP.
// Falls back to email-only if IP is unavailable (better something than nothing).
export const loginRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '15 m'),
  prefix: 'rl:login',
  analytics: true,
});

// Secondary login cap per email regardless of IP to blunt distributed brute force.
export const loginEmailRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, '15 m'),
  prefix: 'rl:login:email',
  analytics: true,
});

// Registration: 5 accounts per IP per hour. Stops the obvious "create 10,000 fake
// accounts" attack. Legitimate users register once and never hit this.
export const registerRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '1 h'),
  prefix: 'rl:register',
  analytics: true,
});

// Forgot-password: 3 requests per email per 15 minutes. Caps the email-bombing
// amplification surface (your Resend bill) and stops slow account enumeration
// via the response time of the user lookup.
export const forgotPasswordRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(3, '15 m'),
  prefix: 'rl:forgot-password',
  analytics: true,
});

// Reset-password: 10 attempts per IP per 15 minutes. Caps brute-force on the
// reset token URL. Tokens are 32 bytes of randomness (2^256), so brute-force is
// computationally infeasible anyway; this is defense-in-depth.
export const resetPasswordRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '15 m'),
  prefix: 'rl:reset-password',
  analytics: true,
});

// KYC submission: 3 submissions per user per hour. KYC uploads three images
// to Cloudinary, so this also caps the upload bandwidth abuse surface.
export const kycSubmitRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(3, '1 h'),
  prefix: 'rl:kyc:submit',
  analytics: true,
});

// Tenant lookup by email: 20 lookups per landlord per hour. Each lookup reveals
// whether an email belongs to a registered tenant, so cap enumeration.
export const tenantLookupRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, '1 h'),
  prefix: 'rl:tenant-lookup',
  analytics: true,
});

// File uploads other than KYC (proofs, photos): 30 per user per hour. Caps
// Cloudinary storage and bandwidth abuse from a single account.
export const uploadRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, '1 h'),
  prefix: 'rl:upload',
  analytics: true,
});

// Agreement PDF rendering is CPU/memory intensive; cap per user.
export const pdfDownloadRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, '1 h'),
  prefix: 'rl:pdf:download',
  analytics: true,
});

// Forgot-password per IP to prevent spraying many victim emails from one host.
export const forgotPasswordIpRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '15 m'),
  prefix: 'rl:forgot-password:ip',
  analytics: true,
});

// Profile updates: 20 per user per 15 minutes.
export const profileUpdateRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, '15 m'),
  prefix: 'rl:profile:update',
  analytics: true,
});

// Messaging: 30 messages per user per minute.
export const messageRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, '1 m'),
  prefix: 'rl:messages:send',
  analytics: true,
});

// Public verification portal: 30 lookups per IP per 10 minutes.
export const publicVerifyRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, '10 m'),
  prefix: 'rl:verify:public',
  analytics: true,
});

// Manual on-chain anchor retries: 10 per user per 15 minutes.
export const anchorRetryRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '15 m'),
  prefix: 'rl:anchor:retry',
  analytics: true,
});

// In-app password change: 5 attempts per user per 15 minutes.
export const passwordChangeRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '15 m'),
  prefix: 'rl:profile:change-password',
  analytics: true,
});

// Email verification resend: 3 requests per user/email per 15 minutes.
export const emailVerificationResendRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(3, '15 m'),
  prefix: 'rl:verify-email:resend',
  analytics: true,
});

// Email verification endpoints per IP: 10 requests per 15 minutes.
export const emailVerificationIpRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '15 m'),
  prefix: 'rl:verify-email:ip',
  analytics: true,
});

/**
 * Helper: try to enforce a rate limit and return whether the request should
 * proceed. Swallows Redis outages (logs them) and returns true so we don't
 * lock the entire app out when Upstash has a hiccup.
 *
 * Returns { allowed: true } on success or Redis failure, { allowed: false,
 * message } when the limit is exceeded.
 */
export async function enforceLimit(
  limiter: Ratelimit,
  key: string,
  exceededMessage: string,
): Promise<{ allowed: boolean; message?: string }> {
  try {
    const { success } = await limiter.limit(key);
    if (!success) {
      return { allowed: false, message: exceededMessage };
    }
    return { allowed: true };
  } catch (err) {
    console.error('[ratelimit] Redis unavailable, allowing request:', err);
    return { allowed: true };
  }
}

const RELEASE_LOCK_SCRIPT =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';

/**
 * Serialises critical sections (such as shared-wallet blockchain nonce allocation)
 * across serverless instances using an Upstash Redis SET NX PX lock.
 */
export async function withDistributedLock<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
  options: { maxWaitMs?: number; retryDelayMs?: number } = {},
): Promise<T> {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return fn();
  }

  const maxWaitMs = options.maxWaitMs ?? 15_000;
  const retryDelayMs = options.retryDelayMs ?? 150;
  const token = randomUUID();
  const deadline = Date.now() + maxWaitMs;
  let acquired = false;

  try {
    while (Date.now() <= deadline) {
      const result = await redis.set(key, token, { nx: true, px: ttlMs });
      if (result === 'OK') {
        acquired = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  } catch (err) {
    console.error('[lock] Redis unavailable, proceeding without lock:', err);
    return fn();
  }

  if (!acquired) {
    throw new Error('Could not acquire lock before timeout');
  }

  try {
    return await fn();
  } finally {
    await redis.eval(RELEASE_LOCK_SCRIPT, [key], [token]).catch(() => null);
  }
}
