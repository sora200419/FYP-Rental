# RentalEase Malaysia

AI-assisted digital tenancy platform for Malaysian residential and corporate rentals. Originally built as a Final Year Project and upgraded toward production readiness.

**Live demo:** [https://fyp-rental.vercel.app](https://fyp-rental.vercel.app)

Landlords list properties and rooms, invite tenants, and generate a tenancy agreement with Claude (Anthropic) from a six-step policy wizard. Tenants review a plain-language summary and red flags in English or Bahasa Malaysia before signing. After signing, the platform tracks:

- the security deposit and monthly rent, with private payment proofs, official PDF receipts, automated due/overdue reminders, and LHDN-ready CSV income export;
- LHDN MyTax (e-Duti Setem) 30-day stamping compliance countdowns, s.47A penalty warnings, and private stamp certificate storage;
- move-in, inspection, and move-out condition reports with private photo evidence, non-GPS EXIF metadata, and TNB/water meter readings;
- the deposit refund settlement at the end of the tenancy.

Key tenancy milestones (agreement text, signed hard-copy PDF/scan, accepted condition reports, deposit settlement, and LHDN stamp certificate) are hashed (SHA-256) and optionally anchored to the Ethereum Sepolia testnet, verifiable publicly via `/verify` and exportable as a PDF/JSON Evidence Bundle.

## Features

| Area | What it does |
|---|---|
| Accounts, Verification & KYC | Registration with Malaysian IC validation, unified anti-enumeration conflict errors, mandatory Terms & PDPA 2010 consent timestamps, hashed 24-hour email verification links (`/verify-email`) with resend support (optional strict login gate via `REQUIRE_EMAIL_VERIFICATION`), in-app password change (revokes stale JWTs via `passwordChangedAt`), password reset by email, and admin-reviewed MyKad KYC (`authenticated` private storage). |
| Languages | English and Bahasa Malaysia across landing page, dashboard shell, notifications, banners, statuses, dashboards, profile, email verification banner, payments, stamp duty calculator, chain verification, meter readings, LHDN stamping card, and tenant tenancy pages. |
| Properties and rooms | One property can hold several rentable rooms, each with its own rent, furnishing and bathroom type. Admins verify property ownership. Photo galleries. |
| Tenancies | Invitation flow (`INVITED → PENDING → ACTIVE → EXPIRED / TERMINATED`), for individual and corporate (company) tenants. Supports co-tenants, renewal, early termination, status filtering, and pagination. |
| AI agreement | Six-step policy wizard, then Claude generates the agreement with Malaysian statutory references (Contracts Act 1950, Specific Relief Act 1950 s.7(2), Distress Act 1951, Stamp Act 1949 Item 49(a), NLC Act 828, PDPA 2010). IC numbers are redacted before leaving the server. Includes a live LHDN Stamp Duty Estimator (Finance Act 2024 rates). |
| Signing & LHDN Stamping | Digital tenant consent plus signed hard-copy scan upload and landlord approval. Content hash (SHA-256), timestamp, and IP are recorded. Post-signing LHDN 30-day stamping countdown, s.47A penalty warning, private Stamp Certificate upload/proxy, and automatic Sepolia anchoring. |
| Multi-Milestone Blockchain & `/verify` | Dedicated `BlockchainAnchor` ledger for `AGREEMENT_TEXT`, `SIGNATURE_PROOF`, `CONDITION_REPORT`, `DEPOSIT_SETTLEMENT`, and `STAMP_CERTIFICATE`. Includes a zero-upload public verification portal (`/verify` + `/api/verify/public`), manual retry endpoint, and downloadable Evidence Bundle PDF/JSON dossier. |
| Payments & Tax Export | Landlord bank details and private DuitNow QR sharing (authenticated streaming proxy). Deposit and monthly rent proofs, automatic rent schedule, official downloadable **PDF rent receipts** for `PAID` months, year/status filters, pagination (20/page), collected/outstanding summary, and formula-injection-safe UTF-8 BOM LHDN rental income **CSV export**. |
| Condition reports | Move-in, move-out and inspection reports with **private authenticated photo streaming** (`/api/files/condition-photos/[photoId]` with `DRAFT` isolation), TNB electricity (kWh) and water (m³) meter readings, non-GPS EXIF timestamp/camera preservation, evidence checklist, counter-evidence/dispute workflow, and side-by-side comparison. |
| Deposit settlement | The landlord proposes deductions linked to private photo evidence. The tenant accepts or disputes each one. The landlord marks the refund paid by uploading private proof. |
| Messaging, Notifications & Cron | Paginated message thread per tenancy, in-app notifications, transactional email (Resend), and a daily Vercel cron covering tenancy expiry (30d/7d), stale invitation cleanup, pending blockchain anchor retries, rent due-soon (3d), overdue rent (days 1/7/14 respecting grace period), and LHDN stamping deadline reminders (7d left / 1d overdue). |
| Privacy, Legal & SEO | Public `/privacy` (PDPA 2010 Act 709 notice, AI redaction disclosure, retention policy) and `/terms` pages, dynamic `icon.tsx`, `apple-icon.tsx`, `opengraph-image.tsx` (`next/og`), `robots.ts`, `sitemap.ts`, `metadataBase`, and Twitter card metadata. |
| Admin and ops | Paginated KYC queue, property verification, user management (verify, revoke, suspend, delete), audit log, `/api/health` readiness endpoint, idempotent demo seed (`prisma/seed.ts`), and GitHub Actions CI (Node 24-native actions). |

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack), React 19, TypeScript 5 (strict) |
| Styling | Tailwind CSS 4 |
| Database | PostgreSQL with Prisma 5 |
| Auth | NextAuth 4 (credentials provider, JWT sessions) with role-based routing in `src/proxy.ts` |
| AI | Anthropic Claude (`@anthropic-ai/sdk`, model `claude-haiku-5-5`) with structured JSON outputs |
| Files | Cloudinary (public property photos + `authenticated` private streaming proxy for KYC, DuitNow QR, signature/payment/deposit/refund proofs, LHDN stamp certificates, and condition report photos) |
| Email | Resend |
| Rate limiting | Upstash Redis (sliding-window rate limits + distributed nonce lock) |
| Blockchain | ethers v6 on the Ethereum Sepolia testnet |
| PDF | @react-pdf/renderer (Agreements, Official Rent Receipts, and Evidence Bundle dossiers) |
| Validation | zod 4, react-hook-form |
| Tests & CI | Vitest (unit + API route integration tests across UTC, MYT, and PST), GitHub Actions (`.github/workflows/ci.yml`) |

## Repository layout

```
.
├── .github/workflows/ci.yml CI pipeline (validate, typecheck, strict lint, 3-TZ tests, build)
├── README.md
├── Project_Limitations.docx Post-upgrade limitations document
├── docs/                    Architecture, deployment, audit and roadmap notes
└── rentalease-malaysia/     The Next.js application (deploy root)
    ├── prisma/              schema.prisma, migrations/, and idempotent seed.ts
    ├── scripts/             Maintenance, asset privatization, and admin bootstrap scripts
    ├── src/
    │   ├── app/             Landing (/), (auth), (dashboard), /verify, /verify-email, /privacy, /terms, SEO routes, api/
    │   ├── components/      UI components (landing/, ui/, wizard/, kyc/, providers/)
    │   ├── lib/             Domain logic, stamp duty, rent reminders, CSV export, EXIF, blockchain, PDF, clients
    │   ├── types/           NextAuth type augmentation
    │   └── proxy.ts         Auth and role guard (Next.js 16 "proxy")
    ├── tests/
    │   ├── unit/            Vitest unit tests for domain helpers & workflows
    │   └── integration/     API route handler integration tests
    ├── vercel.json          Daily cron for expiry, reminders, and anchor retries
    └── .env.example         Every environment variable, documented
```

## Getting started

Prerequisites: Node.js 20.9 or later, a PostgreSQL database, and accounts for Anthropic, Cloudinary, Upstash and Resend. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for where each key comes from.

```bash
cd rentalease-malaysia
npm install
cp .env.example .env
```

Fill in `.env`, apply migrations, optionally load local demo data, and bootstrap the admin account:

```bash
npm run db:migrate
npm run db:seed          # optional local demo accounts & fixtures
npm run admin:bootstrap
npm run dev
```

Open http://localhost:3000 (landing page with live LHDN Stamp Duty calculator, EN/BM toggle, and links to `/verify`, `/privacy`, and `/terms`).

## Scripts

Run these from `rentalease-malaysia/`.

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | `prisma generate && next build` (DB-free production build for local & CI) |
| `npm run build:vercel` | Combined `prisma generate && prisma migrate deploy && admin bootstrap && next build` |
| `npm run db:migrate` | Run `prisma migrate deploy` explicitly against `DATABASE_URL` |
| `npm run db:seed` | Run idempotent demo seed (`prisma/seed.ts`; blocked when `NODE_ENV=production`) |
| `npm run deploy:migrate` | Run migrations followed by admin bootstrap before deploying |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint (Next.js rules and type-aware checks) |
| `npm run lint:strict` | ESLint with `--max-warnings=0` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | All Vitest unit + API integration tests |
| `npm run test:unit` | Unit tests only (`tests/unit`) |
| `npm run test:integration` | API route integration tests only (`tests/integration`) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run admin:bootstrap` | Create the admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` |

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): data model, state machines, auth and roles, external services
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): Vercel setup, migrations, environment variables, health check, cron, private asset migration
- [`docs/AUDIT.md`](docs/AUDIT.md): completed fixes and remaining open items
- [`docs/ROADMAP.md`](docs/ROADMAP.md): completed milestones and suggested next improvements

## Disclaimer

Generated agreements are drafts produced by an AI model. They are not legal advice, and should be reviewed by both parties (and, where appropriate, a lawyer) before signing. On-chain anchoring uses a public **testnet** (Ethereum Sepolia) and is a proof-of-existence demonstration, not a legal record. Stamp duty calculations are estimates only; official filing is performed through LHDN MyTax e-Duti Setem.
