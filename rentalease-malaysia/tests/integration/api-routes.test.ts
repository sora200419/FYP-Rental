import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireActiveSession,
  mockEnforceLimit,
  mockVerifyAgreementOnSepolia,
  mockGetAssetAccessUrl,
  mockProxyPrivateAsset,
  mockTx,
  mockPrisma,
} = vi.hoisted(() => ({
  mockRequireActiveSession: vi.fn(),
  mockEnforceLimit: vi.fn(),
  mockVerifyAgreementOnSepolia: vi.fn(),
  mockGetAssetAccessUrl: vi.fn(),
  mockProxyPrivateAsset: vi.fn(),
  mockTx: {
    $queryRaw: vi.fn(),
    conditionReport: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
  mockPrisma: {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    kycSubmission: {
      updateMany: vi.fn(),
    },
    tenancy: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    agreement: {
      findFirst: vi.fn(),
    },
    blockchainAnchor: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    rentPayment: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/lib/authz', () => ({ requireActiveSession: mockRequireActiveSession }));
vi.mock('@/lib/ratelimit', () => ({
  enforceLimit: mockEnforceLimit,
  profileUpdateRateLimit: { kind: 'profile' },
  pdfDownloadRateLimit: { kind: 'pdf' },
  uploadRateLimit: { kind: 'upload' },
  publicVerifyRateLimit: { kind: 'publicVerify' },
  anchorRetryRateLimit: { kind: 'anchorRetry' },
  withDistributedLock: async (_k: string, _ttl: number, fn: () => unknown) => fn(),
}));
vi.mock('@/lib/blockchain', () => ({
  verifyAgreementOnSepolia: mockVerifyAgreementOnSepolia,
  verifyTransactionOnSepolia: mockVerifyAgreementOnSepolia,
  isSepoliaConfigured: () => false,
  buildOnChainPayload: (hash: string) => ({
    prefix: 'RentalEase:sha256:',
    message: `RentalEase:sha256:${hash}`,
  }),
  anchorRecordToBlockchain: vi.fn(),
}));
vi.mock('@/lib/cloudinary', () => ({
  getAssetAccessUrl: mockGetAssetAccessUrl,
  deleteConditionPhoto: vi.fn(),
}));
vi.mock('@/lib/privateFileResponse', () => ({
  proxyPrivateAsset: mockProxyPrivateAsset,
}));
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(),
  getIp: () => '127.0.0.1',
}));
vi.mock('@/lib/notifications', () => ({ createNotification: vi.fn() }));
vi.mock('@/lib/email', () => ({
  sendInvitationEmail: vi.fn(),
  sendTenancyEndingSoonEmail: vi.fn(),
  sendRentDueSoonEmail: vi.fn(),
  sendRentOverdueEmail: vi.fn(),
  sendStampDutyDeadlineEmail: vi.fn(),
}));

import { GET as healthGet } from '@/app/api/health/route';
import { GET as duitNowQrGet } from '@/app/api/files/duitnow-qr/[landlordId]/route';
import { PATCH as profilePatch } from '@/app/api/profile/route';
import { GET as verifyChainGet } from '@/app/api/agreements/[id]/verify-chain/route';
import { GET as receiptGet } from '@/app/api/payments/[id]/receipt/route';
import { PATCH as conditionReportPatch } from '@/app/api/condition-reports/[id]/route';
import { GET as cronGet } from '@/app/api/cron/expire-tenancies/route';
import { GET as tenanciesGet } from '@/app/api/tenancies/route';

function makeAuthOk(id: string, role: 'LANDLORD' | 'TENANT' | 'ADMIN') {
  return {
    ok: true as const,
    session: {
      user: { id, role, name: 'Test User', email: `${role.toLowerCase()}@test.local` },
    },
  };
}

function makeUnauthorized() {
  return {
    ok: false as const,
    response: NextResponse.json({ error: 'Unauthorised' }, { status: 401 }),
  };
}

describe('Phase 4: API Route Integration Tests', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    mockEnforceLimit.mockResolvedValue({ allowed: true });
    mockGetAssetAccessUrl.mockReturnValue('https://signed.example/qr.png');
    mockProxyPrivateAsset.mockResolvedValue(
      new NextResponse(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' },
      }),
    );
    mockPrisma.$transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: typeof mockTx) => Promise<unknown>)(mockTx);
      }
      return Promise.all(arg as Promise<unknown>[]);
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('GET /api/health', () => {
    it('returns 200 with boolean-only flags and never leaks secrets', async () => {
      process.env.ANTHROPIC_API_KEY = 'sk-super-secret-value';
      process.env.CRON_SECRET = 'cron-super-secret-value';
      mockPrisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

      const res = await healthGet();
      const json = (await res.json()) as {
        status: string;
        checks: { database: { status: string; latencyMs: number } };
        integrations: Record<string, boolean>;
      };
      const rawText = JSON.stringify(json);

      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(json.status).toBe('ok');
      expect(json.checks.database.status).toBe('ok');
      expect(json.integrations.aiConfigured).toBe(true);
      expect(json.integrations.cronSecretConfigured).toBe(true);
      expect(rawText).not.toContain('sk-super-secret-value');
      expect(rawText).not.toContain('cron-super-secret-value');
    });

    it('returns 503 degraded when database probe fails without exposing raw error', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockPrisma.$queryRaw.mockRejectedValue(new Error('postgres://secret@internal/db failed'));

      const res = await healthGet();
      const json = (await res.json()) as {
        status: string;
        checks: { database: { status: string } };
      };
      const rawText = JSON.stringify(json);

      expect(res.status).toBe(503);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(json.status).toBe('degraded');
      expect(json.checks.database.status).toBe('error');
      expect(rawText).not.toContain('postgres://secret');
      errorSpy.mockRestore();
    });
  });

  describe('GET /api/files/duitnow-qr/[landlordId]', () => {
    const landlordRecord = {
      id: 'landlord-1',
      role: 'LANDLORD',
      duitNowQrUrl: 'https://res.cloudinary.com/demo/image/authenticated/qr.png',
      duitNowQrPublicId: 'rentalease/duitnow-qr/qr',
    };

    it('returns 401 when unauthenticated', async () => {
      mockRequireActiveSession.mockResolvedValue(makeUnauthorized());
      const req = new NextRequest('http://localhost/api/files/duitnow-qr/landlord-1');
      const res = await duitNowQrGet(req, {
        params: Promise.resolve({ landlordId: 'landlord-1' }),
      });
      expect(res.status).toBe(401);
    });

    it('returns 404 for an unrelated tenant', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('stranger-1', 'TENANT'));
      mockPrisma.user.findUnique.mockResolvedValue(landlordRecord);
      mockPrisma.tenancy.findFirst.mockResolvedValue(null);

      const req = new NextRequest('http://localhost/api/files/duitnow-qr/landlord-1');
      const res = await duitNowQrGet(req, {
        params: Promise.resolve({ landlordId: 'landlord-1' }),
      });
      expect(res.status).toBe(404);
      expect(mockProxyPrivateAsset).not.toHaveBeenCalled();
    });

    it('streams QR for linked tenant, landlord self, and admin', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(landlordRecord);

      mockRequireActiveSession.mockResolvedValue(makeAuthOk('tenant-linked', 'TENANT'));
      mockPrisma.tenancy.findFirst.mockResolvedValue({ id: 'tenancy-1' });
      const tenantRes = await duitNowQrGet(
        new NextRequest('http://localhost/api/files/duitnow-qr/landlord-1'),
        { params: Promise.resolve({ landlordId: 'landlord-1' }) },
      );
      expect(tenantRes.status).toBe(200);

      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      const landlordRes = await duitNowQrGet(
        new NextRequest('http://localhost/api/files/duitnow-qr/landlord-1'),
        { params: Promise.resolve({ landlordId: 'landlord-1' }) },
      );
      expect(landlordRes.status).toBe(200);

      mockRequireActiveSession.mockResolvedValue(makeAuthOk('admin-1', 'ADMIN'));
      const adminRes = await duitNowQrGet(
        new NextRequest('http://localhost/api/files/duitnow-qr/landlord-1'),
        { params: Promise.resolve({ landlordId: 'landlord-1' }) },
      );
      expect(adminRes.status).toBe(200);
      expect(mockProxyPrivateAsset).toHaveBeenCalledTimes(3);
    });
  });

  describe('PATCH /api/profile (bank details)', () => {
    it('returns 403 when a tenant attempts to set bank details', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('tenant-1', 'TENANT'));
      const req = new NextRequest('http://localhost/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankName: 'Maybank', bankAccountNo: '1640 1234 5678' }),
      });
      const res = await profilePatch(req);
      expect(res.status).toBe(403);
    });

    it('returns 400 for an invalid bank account number', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      const req = new NextRequest('http://localhost/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankAccountNo: 'ABC' }),
      });
      const res = await profilePatch(req);
      expect(res.status).toBe(400);
    });

    it('updates valid landlord payout bank details', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.user.update.mockResolvedValue({
        id: 'landlord-1',
        name: 'Ahmad',
        email: 'ahmad@test.local',
        phone: '0123456789',
        icNumber: '850412145671',
        language: 'en',
        role: 'LANDLORD',
        bankName: 'Maybank',
        bankAccountNo: '1640 1234 5678',
        bankAccountHolder: 'Ahmad bin Razak',
        duitNowQrUrl: null,
      });

      const req = new NextRequest('http://localhost/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bankName: 'Maybank',
          bankAccountNo: '1640   1234 5678',
          bankAccountHolder: 'Ahmad bin Razak',
        }),
      });
      const res = await profilePatch(req);
      const json = (await res.json()) as {
        user: { bankAccountNo: string; hasDuitNowQr: boolean };
      };
      expect(res.status).toBe(200);
      expect(json.user.bankAccountNo).toBe('1640 1234 5678');
      expect(json.user.hasDuitNowQr).toBe(false);
    });
  });

  describe('GET /api/agreements/[id]/verify-chain', () => {
    const content = 'Official Malaysian Tenancy Agreement Body';
    const validHash = createHash('sha256').update(content, 'utf8').digest('hex');

    it('returns 401 when unauthenticated and 404 when unauthorized', async () => {
      mockRequireActiveSession.mockResolvedValue(makeUnauthorized());
      const r1 = await verifyChainGet(
        new NextRequest('http://localhost/api/agreements/ag-1/verify-chain'),
        { params: Promise.resolve({ id: 'ag-1' }) },
      );
      expect(r1.status).toBe(401);

      mockRequireActiveSession.mockResolvedValue(makeAuthOk('stranger-1', 'TENANT'));
      mockPrisma.agreement.findFirst.mockResolvedValue(null);
      const r2 = await verifyChainGet(
        new NextRequest('http://localhost/api/agreements/ag-1/verify-chain'),
        { params: Promise.resolve({ id: 'ag-1' }) },
      );
      expect(r2.status).toBe(404);
    });

    it('verifies intact hash, detects tampering, and handles unanchored agreements', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));

      // Intact + verified on-chain
      mockPrisma.agreement.findFirst.mockResolvedValue({
        id: 'ag-1',
        rawContent: content,
        contentHash: validHash,
        txHash: `0x${'a'.repeat(64)}`,
        status: 'SIGNED',
      });
      mockVerifyAgreementOnSepolia.mockResolvedValue({
        status: 'VERIFIED',
        txHash: `0x${'a'.repeat(64)}`,
        etherscanUrl: `https://sepolia.etherscan.io/tx/0x${'a'.repeat(64)}`,
        blockNumber: 123456,
        blockTimestamp: '2026-01-01T00:00:00.000Z',
        onChainHash: validHash,
        signerMatchesPlatform: true,
        message: 'Verified',
      });
      const verifiedRes = await verifyChainGet(
        new NextRequest('http://localhost/api/agreements/ag-1/verify-chain'),
        { params: Promise.resolve({ id: 'ag-1' }) },
      );
      const verifiedJson = (await verifiedRes.json()) as {
        dbIntegrityValid: boolean;
        chain: { status: string };
      };
      expect(verifiedRes.status).toBe(200);
      expect(verifiedJson.dbIntegrityValid).toBe(true);
      expect(verifiedJson.chain.status).toBe('VERIFIED');

      // Tampered DB content
      mockPrisma.agreement.findFirst.mockResolvedValue({
        id: 'ag-1',
        rawContent: 'TAMPERED TEXT',
        contentHash: validHash,
        txHash: `0x${'a'.repeat(64)}`,
        status: 'SIGNED',
      });
      const tamperedRes = await verifyChainGet(
        new NextRequest('http://localhost/api/agreements/ag-1/verify-chain'),
        { params: Promise.resolve({ id: 'ag-1' }) },
      );
      const tamperedJson = (await tamperedRes.json()) as { dbIntegrityValid: boolean };
      expect(tamperedRes.status).toBe(200);
      expect(tamperedJson.dbIntegrityValid).toBe(false);

      // Unanchored
      mockPrisma.agreement.findFirst.mockResolvedValue({
        id: 'ag-2',
        rawContent: content,
        contentHash: validHash,
        txHash: null,
        status: 'SIGNED',
      });
      const unanchoredRes = await verifyChainGet(
        new NextRequest('http://localhost/api/agreements/ag-2/verify-chain'),
        { params: Promise.resolve({ id: 'ag-2' }) },
      );
      const unanchoredJson = (await unanchoredRes.json()) as { chain: { status: string } };
      expect(unanchoredRes.status).toBe(200);
      expect(unanchoredJson.chain.status).toBe('NOT_ANCHORED');
    });
  });

  describe('GET /api/payments/[id]/receipt', () => {
    const basePayment = {
      id: 'pay-abcd1234',
      status: 'PAID',
      amount: 1800,
      dueDate: new Date('2026-01-01T00:00:00.000Z'),
      paidDate: new Date('2026-01-02T03:00:00.000Z'),
      proofs: [{ id: 'proof-1' }],
      tenancy: {
        leasePartyType: 'INDIVIDUAL',
        companyName: null,
        companyRegistrationNo: null,
        tenant: { name: 'Siti Tenant', email: 'siti@test.local' },
        room: {
          label: 'Master Room',
          property: {
            address: 'Unit A-12-03, Jalan Kiara',
            city: 'Kuala Lumpur',
            state: 'Wilayah Persekutuan',
            landlord: { name: 'Ahmad Landlord', email: 'ahmad@test.local' },
          },
        },
      },
    };

    it('returns 401 unauthenticated and 409 for non-PAID payments', async () => {
      mockRequireActiveSession.mockResolvedValue(makeUnauthorized());
      const r1 = await receiptGet(
        new NextRequest('http://localhost/api/payments/pay-1/receipt'),
        { params: Promise.resolve({ id: 'pay-1' }) },
      );
      expect(r1.status).toBe(401);

      mockRequireActiveSession.mockResolvedValue(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.rentPayment.findFirst.mockResolvedValue({
        ...basePayment,
        status: 'UNDER_REVIEW',
      });
      const r2 = await receiptGet(
        new NextRequest('http://localhost/api/payments/pay-abcd1234/receipt'),
        { params: Promise.resolve({ id: 'pay-abcd1234' }) },
      );
      expect(r2.status).toBe(409);
    });

    it('generates a real PDF rent receipt for a PAID payment', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.rentPayment.findFirst.mockResolvedValue(basePayment);

      const res = await receiptGet(
        new NextRequest('http://localhost/api/payments/pay-abcd1234/receipt'),
        { params: Promise.resolve({ id: 'pay-abcd1234' }) },
      );
      const bytes = new Uint8Array(await res.arrayBuffer());
      const header = Buffer.from(bytes.slice(0, 5)).toString('ascii');

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/pdf');
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(header).toBe('%PDF-');
    });
  });

  describe('PATCH /api/condition-reports/[id]', () => {
    it('validates meter input, enforces creator ownership, and blocks locked reports', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('user-1', 'LANDLORD'));

      const badRes = await conditionReportPatch(
        new NextRequest('http://localhost/api/condition-reports/cr-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ electricityMeterKwh: -10 }),
        }),
        { params: Promise.resolve({ id: 'cr-1' }) },
      );
      expect(badRes.status).toBe(400);

      mockTx.$queryRaw.mockResolvedValue([{ id: 'cr-1' }]);
      mockTx.conditionReport.findUnique.mockResolvedValue({
        id: 'cr-1',
        status: 'PENDING_REVIEW',
        createdById: 'other-user',
      });
      const forbiddenRes = await conditionReportPatch(
        new NextRequest('http://localhost/api/condition-reports/cr-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ waterMeterM3: 120 }),
        }),
        { params: Promise.resolve({ id: 'cr-1' }) },
      );
      expect(forbiddenRes.status).toBe(403);

      mockTx.conditionReport.findUnique.mockResolvedValue({
        id: 'cr-1',
        status: 'ACCEPTED',
        createdById: 'user-1',
      });
      const lockedRes = await conditionReportPatch(
        new NextRequest('http://localhost/api/condition-reports/cr-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ waterMeterM3: 120 }),
        }),
        { params: Promise.resolve({ id: 'cr-1' }) },
      );
      expect(lockedRes.status).toBe(409);

      mockTx.conditionReport.findUnique.mockResolvedValue({
        id: 'cr-1',
        status: 'DRAFT',
        createdById: 'user-1',
      });
      mockTx.conditionReport.update.mockResolvedValue({
        id: 'cr-1',
        electricityMeterKwh: 1450.25,
        waterMeterM3: 320.5,
        meterNotes: 'Smart meter',
      });
      const okRes = await conditionReportPatch(
        new NextRequest('http://localhost/api/condition-reports/cr-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            electricityMeterKwh: 1450.25,
            waterMeterM3: 320.5,
            meterNotes: 'Smart meter',
          }),
        }),
        { params: Promise.resolve({ id: 'cr-1' }) },
      );
      const okJson = (await okRes.json()) as {
        ok: boolean;
        report: { electricityMeterKwh: number; waterMeterM3: number };
      };
      expect(okRes.status).toBe(200);
      expect(okJson.ok).toBe(true);
      expect(okJson.report.electricityMeterKwh).toBe(1450.25);
      expect(okJson.report.waterMeterM3).toBe(320.5);
    });
  });

  describe('GET /api/cron/expire-tenancies', () => {
    it('rejects missing or invalid bearer tokens with 401', async () => {
      process.env.CRON_SECRET = 'expected-cron-secret';

      const missingRes = await cronGet(
        new NextRequest('http://localhost/api/cron/expire-tenancies'),
      );
      expect(missingRes.status).toBe(401);

      const wrongRes = await cronGet(
        new NextRequest('http://localhost/api/cron/expire-tenancies', {
          headers: { authorization: 'Bearer wrong-secret' },
        }),
      );
      expect(wrongRes.status).toBe(401);
    });
  });

  describe('GET /api/tenancies', () => {
    it('returns a bounded array when page is omitted and paginated envelope when requested', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.tenancy.findMany.mockResolvedValue([{ id: 't-1' }]);
      mockPrisma.tenancy.count.mockResolvedValue(25);

      const legacyRes = await tenanciesGet(
        new NextRequest('http://localhost/api/tenancies'),
      );
      const legacyData = (await legacyRes.json()) as Array<{ id: string }>;
      expect(legacyRes.status).toBe(200);
      expect(legacyRes.headers.get('cache-control')).toBe('private, no-store');
      expect(Array.isArray(legacyData)).toBe(true);
      expect(mockPrisma.tenancy.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 100 }),
      );

      const pagedRes = await tenanciesGet(
        new NextRequest('http://localhost/api/tenancies?page=1&limit=10'),
      );
      const pagedData = (await pagedRes.json()) as {
        items: Array<{ id: string }>;
        pagination: { page: number; pageSize: number; total: number; totalPages: number };
      };
      expect(pagedRes.status).toBe(200);
      expect(pagedRes.headers.get('cache-control')).toBe('private, no-store');
      expect(pagedData.items).toHaveLength(1);
      expect(pagedData.pagination).toMatchObject({
        page: 1,
        pageSize: 10,
        total: 25,
        totalPages: 3,
      });
    });
  });
});
