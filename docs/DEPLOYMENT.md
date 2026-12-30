# Deployment

The app is designed for **Vercel** with a managed **PostgreSQL** database (Neon, Supabase, Vercel Postgres, etc.).

## 1. Vercel project

1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `rentalease-malaysia`. The repository root holds only docs, so the build fails without this.
3. Leave the framework preset as Next.js. Use Node.js 20 or later.
4. Add every variable from [`rentalease-malaysia/.env.example`](../rentalease-malaysia/.env.example) under **Settings → Environment Variables**.

The default build command (`npm run build`) runs `prisma generate && next build` so local builds, preview builds, and CI never mutate a database unexpectedly. Apply migrations explicitly before deploying via `npm run deploy:migrate` (which runs `prisma migrate deploy && tsx scripts/bootstrap-admin.ts`), or opt in to `npm run build:vercel` if you intentionally want migrations inside a single Vercel build step.

If your provider gives you a pooled connection string (pgBouncer), use the direct (non-pooled) URL for migrations.

## 2. Third-party services

| Service | Variables | Notes |
|---|---|---|
| PostgreSQL | `DATABASE_URL` | Migrations live in `prisma/migrations` |
| NextAuth | `NEXTAUTH_SECRET`, `NEXTAUTH_URL` | `NEXTAUTH_URL` must be the public URL; email links are built from it |
| Anthropic | `ANTHROPIC_API_KEY` | Model `claude-haiku-5-5` (set in `src/lib/ai.ts`). Create the key in the Claude Console and set a monthly spend limit |
| Cloudinary | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `next.config.ts` limits `next/image` to `res.cloudinary.com/<cloud name>/**`. KYC, DuitNow QR, signature/payment/deposit/refund proofs, LHDN stamp certificates, condition photos, maintenance photos, and chat attachments all use `authenticated` private storage served via `/api/files/*` |
| Upstash Redis | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Rate limiting and distributed lock for blockchain nonce serialization |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM` | Verify the sender domain. Resend's default test sender only delivers to your own address |
| Email verification (optional) | `REQUIRE_EMAIL_VERIFICATION` | Set `"true"` once Resend domain verification is active to block unverified non-admin sign-ins. Default `"false"` keeps onboarding usable with a dashboard verification banner |
| Sentry (optional) | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Enables PDPA-scrubbed error tracking (`src/lib/observability.ts`) and optional build-time source maps. Leave unset to disable cleanly |
| Admin bootstrap | `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ characters), `ADMIN_NAME` (optional) | Created via `npm run deploy:migrate` or `npm run admin:bootstrap`. If a non-admin account already uses `ADMIN_EMAIL` it is left alone; pick another email |
| Sepolia (optional) | `BLOCKCHAIN_PRIVATE_KEY`, `SEPOLIA_RPC_URL` | Dedicated wallet with test ETH only. If unset, anchoring is skipped and logged |

## 3. Health check, E2E & CI

- **`GET /api/health`** (excluded from NextAuth proxy middleware in `src/proxy.ts`): probes PostgreSQL with `SELECT 1` and returns `200 ok` or `503 degraded` along with boolean-only integration configuration flags (including `sentryConfigured`) and `Cache-Control: no-store`. Never exposes secrets or raw error strings.
- **Playwright E2E** (`npm run test:e2e`): verifies 8 DB-free core flows (landing EN/BM cookie persistence, Stamp Duty calculator, `/privacy` & `/terms`, SEO routes, `/verify` Web Crypto SHA-256, auth redirects, `/login` BM toggle, `/register` consent validation & BM cookie persistence). Optionally set `E2E_LANDLORD_EMAIL` and `E2E_LANDLORD_PASSWORD` to include the authenticated landlord smoke test.
- **GitHub Actions CI** (`.github/workflows/ci.yml`): uses Node 24-native actions (`actions/checkout@v7`, `actions/setup-node@v7`) to run `prisma validate`, `prisma generate`, `npm run typecheck`, `npm run lint:strict`, `npm test` across default / `Asia/Kuala_Lumpur` / `America/Los_Angeles` timezones, `npm run build`, and DB-free Playwright E2E (`npm run test:e2e`) on every push and PR to `main`.

## 4. Cron

`rentalease-malaysia/vercel.json` schedules `/api/cron/expire-tenancies` daily at `0 17 * * *`, which is 17:00 UTC (01:00 Malaysia time). It handles tenancy expiry, stale invitation cleanup, ending-soon notices (30d/7d), pending Sepolia anchor retries, rent due-soon reminders (3d), overdue rent notices (days 1/7/14 respecting grace period), and LHDN 30-day stamping deadline reminders (7d left / 1d overdue).

- Set `CRON_SECRET` in Vercel. Vercel then sends `Authorization: Bearer <CRON_SECRET>` automatically.
- To trigger it by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-domain>/api/cron/expire-tenancies
```

## 5. Database operations

Run these from `rentalease-malaysia/` with `DATABASE_URL` set.

```bash
npm run db:migrate
```

```bash
npm run deploy:migrate   # applies migrations and bootstraps ADMIN_EMAIL
```

```bash
npm run db:seed          # local/demo seed only (blocked when NODE_ENV=production)
```

```bash
npx prisma studio
```

To create a new migration during development:

```bash
npx prisma migrate dev --name <change>
```

`scripts/delete-users.ts` hard-deletes test accounts together with their dependent rows:

```bash
npx tsx scripts/delete-users.ts <userId> [<userId> ...]
```

### One-off: make existing sensitive files private

KYC images, signed agreement scans, payment/deposit/refund slips, and condition report photos uploaded before the switch to private storage stay public until migrated. Run this once per environment, with that environment's `DATABASE_URL` and `CLOUDINARY_*` set. It is safe to run again.

```bash
npx tsx scripts/make-private-assets.ts
```

## 6. Before a production deploy

- `npm run typecheck`, `npm run lint:strict`, and `npm test` all pass (and CI is green).
- `npm run build` succeeds without database mutations.
- `npm run deploy:migrate` succeeds against the target database before traffic shifts.
- `GET /api/health` returns `200` with `status: "ok"` and expected `integrations` flags set to `true`.
- The admin account can log in. KYC approval works, private proofs stream properly, and each emailed link opens the correct page.
- Run the cron once by hand and check the JSON summary.
- **Never commit or zip `.env`.** If a `.env` with real keys was ever shared (for example inside a submission archive), rotate every key in it.
