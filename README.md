# RentalEase Malaysia

AI-assisted digital tenancy platform for Malaysian residential rentals. Built as a Final Year Project.

Landlords list properties and rooms, invite tenants, and generate a tenancy agreement with Claude (Anthropic) from a six-step policy wizard. Tenants review a plain-language summary and red flags, in English or Bahasa Malaysia, before signing. After signing, the platform tracks:

- the deposit and monthly rent, with uploaded payment proofs;
- move-in and move-out condition reports, with photo evidence;
- the deposit refund settlement at the end of the tenancy.

Signed agreements are hashed (SHA-256), and the hash can optionally be anchored to the Ethereum Sepolia testnet as proof of existence.

## Features

| Area | What it does |
|---|---|
| Accounts and KYC | Registration with Malaysian IC validation. Identity verification uses IC front, IC back and a selfie, reviewed by an admin; identity files are stored privately and opened through short-lived signed links. Password reset by email. Accounts can be suspended or soft-deleted. |
| Languages | English and Bahasa Malaysia across landing page, dashboard shell, notifications, banners, statuses, dashboards, profile, payments, stamp duty calculator, chain verification, meter readings, and tenant tenancy pages. |
| Properties and rooms | One property can hold several rentable rooms, each with its own rent, furnishing and bathroom type. Admins verify property ownership. Photo galleries. |
| Tenancies | Invitation flow (INVITED → PENDING → ACTIVE → EXPIRED / TERMINATED), for individual and corporate (company) tenants. Supports co-tenants, renewal, early termination, status filtering, and pagination. |
| AI agreement | Six-step policy wizard, then Claude generates the agreement with Malaysian statutory references (Contracts Act 1950, Specific Relief Act 1950 s.7(2), Distress Act 1951, Stamp Act 1949 Item 49(a), NLC Act 828, PDPA 2010). Landlords can edit with AI assist. Includes a live LHDN Stamp Duty Estimator (Finance Act 2024 rates). |
| Signing | The tenant signs digitally, then uploads a signed hard copy for the landlord to approve. Content hash (SHA-256), timestamp, and IP are recorded. Optional Ethereum Sepolia anchoring with in-app **Verify on Sepolia** check and PDF export. |
| Payments | Landlord bank details and private DuitNow QR sharing (authenticated streaming proxy). Deposit and monthly rent proofs, automatic rent schedule, and official downloadable **PDF rent receipts** for `PAID` months. |
| Condition reports | Move-in, move-out and inspection reports with TNB electricity (kWh) and water (m³) meter readings, non-GPS EXIF timestamp/camera preservation, evidence checklist, counter-evidence/dispute workflow, and side-by-side comparison. |
| Deposit settlement | The landlord proposes deductions linked to photo evidence. The tenant accepts or disputes each one. The landlord marks the refund paid by uploading private proof. |
| Messaging and notifications | Paginated message thread per tenancy, in-app notifications, transactional email, and reminders 30 and 7 days before a tenancy ends. |
| Admin and ops | Paginated KYC queue, property verification, user management (verify, revoke, suspend, delete), audit log, `/api/health` readiness endpoint, idempotent demo seed (`prisma/seed.ts`), and GitHub Actions CI. |

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack), React 19, TypeScript 5 (strict) |
| Styling | Tailwind CSS 4 |
| Database | PostgreSQL with Prisma 5 |
| Auth | NextAuth 4 (credentials provider, JWT sessions) with role-based routing in `src/proxy.ts` |
| AI | Anthropic Claude (`@anthropic-ai/sdk`, model `claude-haiku-5-5`) with structured JSON outputs |
| Files | Cloudinary (public property/condition photos + authenticated private proxy for KYC, DuitNow QR, payment/deposit/refund/signature proofs) |
| Email | Resend |
| Rate limiting | Upstash Redis |
| Blockchain | ethers v6 on the Ethereum Sepolia testnet |
| PDF | @react-pdf/renderer (Agreements & Official Rent Receipts) |
| Validation | zod 4, react-hook-form |
| Tests & CI | Vitest (unit + API route integration tests), GitHub Actions (`.github/workflows/ci.yml`) |

## Repository layout

```
.
├── .github/workflows/ci.yml CI pipeline (validate, typecheck, strict lint, 3-TZ tests, build)
├── README.md
├── Project_Limitations.docx Updated post-upgrade limitations document
├── docs/                    Architecture, deployment, audit and roadmap notes
└── rentalease-malaysia/     The Next.js application (deploy root)
    ├── prisma/              schema.prisma, migrations/, and idempotent seed.ts
    ├── scripts/             Maintenance and admin bootstrap scripts
    ├── src/
    │   ├── app/             Landing page (/), (auth), (dashboard), api/ (including /api/health)
    │   ├── components/      UI components (landing/, ui/, wizard/, kyc/, providers/)
    │   ├── lib/             Domain logic, stamp duty, EXIF, pagination, workflows, clients
    │   ├── types/           NextAuth type augmentation
    │   └── proxy.ts         Auth and role guard (Next.js 16 "proxy", excluding /api/health)
    ├── tests/
    │   ├── unit/            Vitest unit tests for domain helpers & workflows
    │   └── integration/     API route handler integration tests
    ├── vercel.json          Daily cron for tenancy expiry and reminders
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

Open http://localhost:3000 (landing page with live LHDN Stamp Duty calculator and EN/BM toggle).

## Scripts

Run these from `rentalease-malaysia/`.

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | `prisma generate && next build` (DB-free production build for local & CI) |
| `npm run build:vercel` | Optional combined `prisma generate && prisma migrate deploy && admin bootstrap && next build` |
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
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): Vercel setup, split migrations, environment variables, health check, cron
- [`docs/AUDIT.md`](docs/AUDIT.md): known issues and limitations awaiting a decision
- [`docs/ROADMAP.md`](docs/ROADMAP.md): suggested improvements

## Disclaimer

Generated agreements are drafts produced by an AI model. They are not legal advice, and should be reviewed by both parties (and, where appropriate, a lawyer) before signing. On-chain anchoring uses a public **testnet** and is a proof-of-existence demonstration, not a legal record. Stamp duty calculations are estimates only; official filing is performed through LHDN MyTax e-Duti Setem.
