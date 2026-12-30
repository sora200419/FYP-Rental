# Roadmap

Suggested improvements, ordered by value for an FYP demo and for real-world feasibility. See [`AUDIT.md`](AUDIT.md) for the specific open issues each item addresses. Items marked ✅ are done; see AUDIT.md → Round 2.

## 1. Make it dependable (first)

| Item | Why |
|---|---|
| ✅ **CI on every push.** GitHub Actions workflow (`.github/workflows/ci.yml`, Node 24 actions v7) running `prisma validate`, `typecheck`, `lint:strict`, 3-TZ `npm test`, `npm run build`, and DB-free Playwright E2E (`npm run test:e2e`). | Catches regressions before deployment. |
| ✅ **Seed script with demo accounts.** `prisma/seed.ts` (admin, landlord, verified property, two rooms, tenants, demo milestones). | One-command demo setup. |
| ✅ **Route-level + E2E tests for core flows** (Vitest unit + mocked API integration across UTC/MYT/PST, plus Playwright E2E core flows running in GitHub Actions CI). | Next step: expand authenticated Playwright coverage with ephemeral Postgres in CI. |
| ✅ **Private storage for all sensitive documents.** KYC, DuitNow QR, signature/payment/deposit/refund proofs, LHDN stamp certificates, condition photos, maintenance photos, and chat attachments all use Cloudinary `authenticated` assets via `/api/files/*`. | Run `scripts/make-private-assets.ts` once for any legacy public uploads. |
| ✅ **Move admin bootstrap into a script.** | Done: runs via `deploy:migrate` or `build:vercel`. |

## 2. Make the framework easier to extend

- **Shared route helpers.** Expand `src/lib/authz.ts` with `requireLandlordTenancy(id)` and `requireTenantTenancy(id)`.
- **One validation style.** Validate every request body with zod via a small `parseBody(request, schema)` helper.
- **Status transitions in one place.** Extend `src/lib/*Workflow.ts` so each state machine exposes `canTransition(from, to, actor)`.
- **Shared formatting and UI primitives.** Move duplicated `formatRM` / `formatDate` helpers to `src/lib/format.ts` and extract generic `ProofUploader` / `ReviewCard` components.
- ✅ **Reliable background work.** `after()` is now used for email verification, password reset, and blockchain anchoring hooks.
- ✅ **Observability & error boundaries.** Optional PDPA-scrubbed `@sentry/nextjs` instrumentation (`src/lib/observability.ts`), `global-error.tsx`, and `error.tsx`.
- ✅ **Split `AgreementViewer.tsx`** into modular reader, red-flags, history, and signing-audit components (`src/components/ui/agreement/*`) with dark-theme styling and EN/BM UI localization.

## 3. Product features that strengthen the project

- ✅ **Cookie-persisted Bahasa Malaysia UI** — full EN/BM UI coverage across landing page, public `/verify`, auth screens (`/login`, `/register`, `/forgot-password`, `/reset-password`), shell, 6-step policy wizard internals, agreement editor/actions, condition reports, deposit settlement, dashboards, statuses, email verification banner, stamping card, payments export, maintenance, late fees, meter readings, tenant tenancy/corporate read-only views, pagination, and Admin dashboard & tools. (Formal legal agreement text remains English-only with EN/BM summaries and red flags.)
- ✅ **Multi-tenancy tenant view** — `/dashboard/tenant/tenancy` list plus `/dashboard/tenant/tenancy/[id]`.
- ✅ **Landlord-side cancellation** of invitations and not-yet-started tenancies, and expiry of unanswered invitations after 30 days. Next: expiry of stale `PENDING` tenancies.
- ✅ **Property editing**, including resubmission after an admin rejection.
- ✅ **"Verify on chain" & public `/verify` portal** — multi-milestone `BlockchainAnchor` ledger, in-app panel, public zero-upload `/verify`, and Evidence Bundle PDF/JSON export.
- ✅ **Rent reminders, overdue notices & LHDN stamping alerts**, sent daily by `/api/cron/expire-tenancies`.
- ✅ **Pagination and filters** on landlord payments (plus CSV tax export), admin users, admin properties, and the audit log.
- ✅ **Email verification & PDPA consent** — `/verify-email`, hashed tokens, `/privacy`, `/terms`, and unified anti-enumeration registration errors.
- ✅ **Maintenance tickets, late penalty calculation & private chat attachments** (Route C) — `MaintenanceTicket` workflow with SLA deadlines, overdue penalty calculation with waive/restore audit trail, and private image/PDF chat attachments.
- ✅ **Corporate occupants (read-only access)** — `LINKED` corporate occupants can view tenancy details, finalized agreement PDFs, condition reports/photos, deposit review, blockchain anchors, evidence bundles, and masked occupant rosters while signing, payments, messaging, and edits stay restricted to the authorized signatory.

## 4. Feasibility and scale notes

- ✅ **Privacy with the AI provider.** IC numbers are redacted before every Claude request (`src/lib/icRedaction.ts`), and non-IC fields sent to Anthropic are explicitly disclosed on `/privacy` and the registration consent checkbox.
- **AI cost and latency.** Generation is the slowest path. Claude Haiku 5.5 is the low-cost choice; if agreement quality needs more, move only `generateTenancyAgreement` to Claude Sonnet 5.5 and keep Haiku for the rest.
- **Blockchain.** Sepolia is a free testnet. Present it as tamper evidence, and keep the database `contentHash` as the source of truth. Next option: smart contract registry (Route D).
- **Legal.** Agreements are drafts. Terms & disclaimers live at `/terms` and the signing screen.
- **Data protection (PDPA 2010).** Private storage, masked IC numbers, and retention terms are documented at `/privacy`.
