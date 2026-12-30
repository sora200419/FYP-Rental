# RentalEase Malaysia

[![CI](https://github.com/sora200419/FYP-Rental/actions/workflows/ci.yml/badge.svg)](https://github.com/sora200419/FYP-Rental/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-0f172a?logo=nextdotjs)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Prisma 5](https://img.shields.io/badge/Prisma-5-2D3748?logo=prisma)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-managed-4169E1?logo=postgresql&logoColor=white)
![Ethereum Sepolia](https://img.shields.io/badge/Ethereum-Sepolia-3C3C3D?logo=ethereum)
![Playwright](https://img.shields.io/badge/E2E-Playwright-2EAD33?logo=playwright&logoColor=white)

Production-oriented digital tenancy management platform for Malaysian residential and corporate rentals. Originally built as a Final Year Project and upgraded across four engineering phases plus Blockchain Stage 1 and Routes A, B, C, and E.

**Live links:** [App](https://fyp-rental.vercel.app) · [Public Verifier (`/verify`)](https://fyp-rental.vercel.app/verify) · [Privacy Policy (PDPA 2010)](https://fyp-rental.vercel.app/privacy) · [Terms of Service](https://fyp-rental.vercel.app/terms)

## Architecture

```mermaid
flowchart LR
  User["Browser (EN / BM + re_lang cookie)"] --> Next["Next.js 16 App Router + src/proxy.ts"]
  Next --> Auth["NextAuth 4 JWT Sessions"]
  Next --> DB["PostgreSQL (Prisma 5)"]
  Next --> AI["Anthropic Claude (IC-redacted)"]
  Next --> Cloud["Cloudinary (Public + Private Proxy)"]
  Next --> Redis["Upstash Redis (Rate Limit + Nonce Lock)"]
  Next --> Resend["Resend (Transactional Email)"]
  Next --> Chain["Ethereum Sepolia (ethers v6)"]
  Next --> Sentry["Sentry (Optional PDPA-scrubbed)"]
  Cron["Vercel Daily Cron"] --> Next
```

## Tenancy Lifecycle

```mermaid
flowchart TD
  Invite["1. Invite & MyKad KYC"] --> Wizard["2. 6-Step Policy Wizard & AI Draft"]
  Wizard --> Sign["3. Sign, Hard-Copy Proof & Sepolia Anchor"]
  Sign --> Stamp["4. LHDN 30-Day e-Duti Setem Tracking"]
  Stamp --> Rent["5. Deposit, Rent Proofs, PDF Receipts & Late Fees"]
  Rent --> Ops["6. Maintenance Tickets, SLA & Private Chat Files"]
  Ops --> MoveOut["7. Condition Reports, EXIF, Meters & Refund Settlement"]
  MoveOut --> Verify["8. Public /verify & Evidence Bundle PDF/JSON"]
```

## Features

| Area | What it does |
|---|---|
| Accounts, Verification & KYC | Registration with Malaysian IC validation, unified anti-enumeration conflict errors, mandatory Terms & PDPA 2010 consent timestamps, hashed 24-hour email verification links (`/verify-email`) with resend support (optional login gate via `REQUIRE_EMAIL_VERIFICATION`), in-app password change (revokes stale JWTs via `passwordChangedAt`), password reset by email, and admin-reviewed MyKad KYC (`authenticated` private storage). |
| Bilingual EN / BM Parity | Cookie-persisted (`re_lang`) English and Bahasa Malaysia across landing page, public `/verify`, auth screens (`/login`, `/register`, `/forgot-password`, `/reset-password`), dashboard shell, 6-step policy wizard internals, agreement editor/actions, condition reports, deposit settlement, notifications, banners, statuses, payments, maintenance, late fees, stamp duty calculator, meter readings, LHDN stamping card, pagination, and Admin dashboard & tools. (Formal legal agreement text remains English-only paired with EN/BM summaries and red flags.) |
| Properties & Rooms | Multi-room properties with individual rent, furnishing, and bathroom types; admin ownership verification; photo galleries; editing and resubmission after rejection. |
| Tenancies & Corporate Read-Only Access | Lifecycle `INVITED → PENDING → ACTIVE → EXPIRED / TERMINATED` for individual and corporate tenants, co-tenants, **read-only access for `LINKED` corporate occupants** (masked sibling ICs, read-only PDFs/reports/anchors/evidence bundle; writes reserved for authorized signatory), renewal, early termination, status filters, and pagination. |
| AI Agreement & Stamp Duty | Six-step policy wizard feeding Anthropic Claude (`claude-haiku-5-5`) with Malaysian statutory references (Contracts Act 1950, Specific Relief Act 1950 s.7(2), Distress Act 1951, Stamp Act 1949 Item 49(a), NLC Act 828, PDPA 2010), rendered by a modular dark-themed `AgreementViewer` (`src/components/ui/agreement/*`). MyKad numbers are redacted before leaving the server. Includes a live LHDN Stamp Duty Estimator (Finance Act 2024 rates). |
| Signing & LHDN Stamping | Digital tenant consent plus signed hard-copy scan upload and landlord approval, recording SHA-256 hash, timestamp, and IP. Post-signing LHDN 30-day stamping countdown, s.47A penalty warning, private Stamp Certificate upload/proxy, and Sepolia anchoring. |
| Multi-Milestone Blockchain & `/verify` | Dedicated `BlockchainAnchor` ledger for `AGREEMENT_TEXT`, `SIGNATURE_PROOF`, `CONDITION_REPORT`, `DEPOSIT_SETTLEMENT`, and `STAMP_CERTIFICATE`. Includes a zero-upload public verification portal (`/verify` using browser Web Crypto SHA-256 + `/api/verify/public`), manual retry endpoint, and Evidence Bundle PDF/JSON export. |
| Payments, Late Penalties & Tax Export | Private bank/DuitNow QR sharing, deposit & monthly rent proofs, automatic rent schedule, official **PDF rent receipts** for `PAID` months, server-computed overdue late penalties honoring agreement grace period with landlord **waive/restore audit trail**, year/status filters, pagination (20/page), and formula-injection-safe UTF-8 BOM LHDN rental income **CSV export**. |
| Maintenance & Repair Tickets | Dedicated landlord and tenant `/maintenance` boards (`MaintenanceTicket`, `MaintenancePhoto`, `MaintenanceComment`) linked to agreement repair responsibility and SLA commitments, status workflow (`OPEN → IN_PROGRESS → RESOLVED → CLOSED / REJECTED`), private photo streaming proxy (`/api/files/maintenance-photos/[photoId]`), SLA breach indicators, and email notifications. |
| Condition Reports & Deposit Settlement | Move-in, inspection, and move-out reports with **private authenticated photo streaming** (`/api/files/condition-photos/[photoId]` with `DRAFT` isolation), TNB electricity (kWh) & water (m³) meter readings, non-GPS EXIF timestamp/camera preservation, side-by-side comparison, deduction proposals, dispute workflow, and private refund proof uploads. |
| Private Chat Attachments & Cron | Paginated tenancy message thread supporting `multipart/form-data` JPG/PNG/WebP/PDF attachments streamed privately via `/api/files/message-attachments/[messageId]`. Daily Vercel cron covers tenancy expiry (30d/7d), stale invitations, anchor retries, rent due-soon (3d), overdue rent (days 1/7/14), and LHDN stamping alerts (7d left / 1d overdue). |
| Observability, Legal & SEO | Optional **Sentry** (`@sentry/nextjs`) instrumentation across server, edge, client, `error.tsx`, and `global-error.tsx` with PDPA-safe IC/Bearer/token scrubbing (`src/lib/observability.ts`), dynamic CSP origin, `/api/health` readiness endpoint (`sentryConfigured`), public `/privacy` & `/terms`, dynamic `icon.tsx`, `apple-icon.tsx`, `opengraph-image.tsx`, `robots.ts`, and `sitemap.ts`. |
| Admin & Ops | Bilingual paginated KYC queue, property verification, user management (verify, revoke, suspend, delete), audit log, idempotent demo seed (`prisma/seed.ts`), and Node 24-native GitHub Actions CI with Playwright E2E. |

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack), React 19, TypeScript 5 (strict) |
| Styling | Tailwind CSS 4 |
| Database | PostgreSQL with Prisma 5 |
| Auth | NextAuth 4 (credentials provider, JWT sessions) with role-based routing in `src/proxy.ts` |
| AI | Anthropic Claude (`@anthropic-ai/sdk`, model `claude-haiku-5-5`) with structured JSON outputs |
| Files | Cloudinary (public property photos + `authenticated` private streaming proxy via `/api/files/*`) |
| Email | Resend |
| Rate Limiting | Upstash Redis (sliding-window rate limits + distributed nonce lock) |
| Blockchain | ethers v6 on the Ethereum Sepolia testnet |
| Observability | Sentry (`@sentry/nextjs`, optional) with PDPA 2010 event scrubbing |
| PDF | `@react-pdf/renderer` (Agreements, Official Rent Receipts, Evidence Bundles) |
| Validation | zod 4, react-hook-form |
| Testing & CI | Vitest (unit + API route integration across UTC, MYT, PST), Playwright E2E in GitHub Actions CI |

## Repository Layout

```text
.
├── .github/workflows/ci.yml   CI pipeline (validate, typecheck, strict lint, 3-TZ tests, build, Playwright E2E)
├── README.md
├── Project_Limitations.docx   Post-upgrade limitations document
├── docs/                      Architecture, deployment, audit, and roadmap documentation
└── rentalease-malaysia/       Next.js application (Vercel Root Directory)
    ├── prisma/                schema.prisma, migrations/, and idempotent seed.ts
    ├── scripts/               Maintenance, asset privatization, and admin bootstrap scripts
    ├── sentry.*.config.ts     Optional server & edge Sentry initialization
    ├── playwright.config.ts   Playwright config (uses system Chrome when available)
    ├── src/
    │   ├── app/               Landing (/), (auth), (dashboard), /verify, /verify-email, /privacy, /terms, SEO, api/
    │   ├── components/        UI components (landing/, verify/, ui/, wizard/, kyc/, providers/)
    │   ├── lib/               Domain logic, maintenance, latePenalty, langCookie, observability, blockchain, PDF
    │   ├── instrumentation*.ts Next.js server/edge/client Sentry hooks
    │   └── proxy.ts           Auth and role guard (Next.js 16 proxy)
    ├── tests/
    │   ├── unit/              Vitest unit tests
    │   ├── integration/       API route handler integration tests
    │   └── e2e/               Playwright browser E2E specs
    ├── vercel.json            Daily cron schedule (0 17 * * *)
    └── .env.example           Documented environment variables
```

## Quick Start

Prerequisites: Node.js 20.9+, PostgreSQL, and API keys for Anthropic, Cloudinary, Upstash, and Resend (see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)).

```bash
cd rentalease-malaysia
npm install
cp .env.example .env
# Fill in .env, then run:
npm run db:migrate
npm run db:seed          # optional local demo data (blocked in production)
npm run admin:bootstrap
npm run dev
```

Open http://localhost:3000.

## Testing & Scripts

Run from `rentalease-malaysia/`.

| Command | Purpose |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | DB-free `prisma generate && next build` (CI & local) |
| `npm run build:vercel` | Combined `prisma generate && prisma migrate deploy && admin bootstrap && next build` |
| `npm run db:migrate` | Apply Prisma migrations (`prisma migrate deploy`) |
| `npm run db:seed` | Run idempotent demo seed (`prisma/seed.ts`) |
| `npm run deploy:migrate` | Run migrations followed by admin bootstrap |
| `npm run lint:strict` | ESLint with `--max-warnings=0` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit + API integration suite (verified under UTC, `Asia/Kuala_Lumpur`, `America/Los_Angeles`) |
| `npm run test:e2e` | Run Playwright headless browser E2E suite (DB-free core flows + optional credential-gated landlord smoke test) |
| `npm run test:e2e:ui` | Launch Playwright interactive test runner |
| `npm run admin:bootstrap` | Create admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` |

## Environment Variables

Full details live in [`rentalease-malaysia/.env.example`](rentalease-malaysia/.env.example) and [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

- **Required:** `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `ANTHROPIC_API_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
- **Optional:**
  - `BLOCKCHAIN_PRIVATE_KEY`, `SEPOLIA_RPC_URL` — Ethereum Sepolia anchoring (skipped cleanly if unset).
  - `REQUIRE_EMAIL_VERIFICATION` — set `"true"` to block unverified non-admin logins once Resend domain verification is live (default `"false"`).
  - `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` — optional error monitoring & source-map upload (disabled cleanly if unset).
  - `E2E_LANDLORD_EMAIL`, `E2E_LANDLORD_PASSWORD`, `PLAYWRIGHT_BASE_URL` — optional authenticated Playwright smoke test targets.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): data model, state machines, auth & roles, external services
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): Vercel setup, migrations, environment variables, health check, cron, private asset migration
- [`docs/AUDIT.md`](docs/AUDIT.md): completed fixes and remaining open items
- [`docs/ROADMAP.md`](docs/ROADMAP.md): completed milestones and suggested next improvements

## Disclaimer

Generated agreements are drafts produced by an AI model — they are not legal advice and should be reviewed by both parties (and a qualified lawyer where appropriate) before signing. On-chain anchoring uses a public **testnet** (Ethereum Sepolia) strictly as a proof-of-existence integrity aid, not a legal registry. Stamp duty calculations are estimates only; official filing is performed through LHDN MyTax e-Duti Setem.
