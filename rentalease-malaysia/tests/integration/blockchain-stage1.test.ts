import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireActiveSession,
  mockEnforceLimit,
  mockVerifyTransactionOnSepolia,
  mockAnchorRecordToBlockchain,
  mockPrisma,
} = vi.hoisted(() => ({
  mockRequireActiveSession: vi.fn(),
  mockEnforceLimit: vi.fn(),
  mockVerifyTransactionOnSepolia: vi.fn(),
  mockAnchorRecordToBlockchain: vi.fn(),
  mockPrisma: {
    blockchainAnchor: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    agreement: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    agreementSignatureProof: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    conditionReport: {
      findUnique: vi.fn(),
    },
    depositRefund: {
      findUnique: vi.fn(),
    },
    tenancy: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/lib/authz', () => ({ requireActiveSession: mockRequireActiveSession }));
vi.mock('@/lib/ratelimit', () => ({
  enforceLimit: mockEnforceLimit,
  publicVerifyRateLimit: { kind: 'publicVerify' },
  anchorRetryRateLimit: { kind: 'anchorRetry' },
  pdfDownloadRateLimit: { kind: 'pdf' },
  withDistributedLock: async (_k: string, _ttl: number, fn: () => unknown) => fn(),
}));
vi.mock('@/lib/blockchain', () => ({
  verifyTransactionOnSepolia: mockVerifyTransactionOnSepolia,
  verifyAgreementOnSepolia: mockVerifyTransactionOnSepolia,
  anchorRecordToBlockchain: mockAnchorRecordToBlockchain,
  isSepoliaConfigured: () => true,
  buildOnChainPayload: (hash: string, recordType = 'AGREEMENT_TEXT') =>
    recordType === 'AGREEMENT_TEXT'
      ? { prefix: 'RentalEase:sha256:', message: `RentalEase:sha256:${hash}` }
      : {
          prefix: `RentalEase:v1:${recordType}:sha256:`,
          message: `RentalEase:v1:${recordType}:sha256:${hash}`,
        },
}));

import { GET as publicVerifyGet, POST as publicVerifyPost } from '@/app/api/verify/public/route';
import { POST as agreementRetryPost } from '@/app/api/agreements/[id]/verify-chain/route';
import { GET as anchorsGet, POST as anchorsPost } from '@/app/api/tenancies/[id]/anchors/route';
import { GET as evidenceBundleGet } from '@/app/api/tenancies/[id]/evidence-bundle/route';

function sha256(s: string) {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}

function makeAuthOk(id: string, role: 'LANDLORD' | 'TENANT' | 'ADMIN' = 'LANDLORD') {
  return {
    ok: true as const,
    session: {
      user: { id, role, name: 'Test User', email: 'test@example.local' },
    },
  };
}

function makeUnauthorized() {
  return {
    ok: false as const,
    response: NextResponse.json({ error: 'Unauthorised' }, { status: 401 }),
  };
}

describe('Blockchain Stage 1: API Route Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnforceLimit.mockResolvedValue({ allowed: true });
    mockPrisma.blockchainAnchor.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.agreement.updateMany.mockResolvedValue({ count: 1 });
  });

  describe('/api/verify/public', () => {
    it('returns 400 for invalid query strings', async () => {
      const req = new NextRequest('http://localhost:3000/api/verify/public?q=bad-input');
      const res = await publicVerifyGet(req);
      expect(res.status).toBe(400);
      expect(res.headers.get('cache-control')).toBe('no-store');
    });

    it('returns 429 when rate limit is exceeded', async () => {
      mockEnforceLimit.mockResolvedValueOnce({ allowed: false, message: 'Slow down' });
      const req = new NextRequest('http://localhost:3000/api/verify/public', {
        method: 'POST',
        body: JSON.stringify({ query: sha256('abc') }),
        headers: { 'Content-Type': 'application/json' },
      });
      const res = await publicVerifyPost(req);
      expect(res.status).toBe(429);
    });

    it('verifies a SHA-256 match against BlockchainAnchor with zero PII leakage', async () => {
      const hash = sha256('agreement-v1');
      const txHash = `0x${'11'.repeat(32)}`;
      mockPrisma.blockchainAnchor.findFirst.mockResolvedValueOnce({
        id: 'anc_12345678',
        recordType: 'AGREEMENT_TEXT',
        label: 'Digital Tenancy Agreement',
        payloadHash: hash,
        txHash,
        status: 'BROADCAST',
        blockNumber: null,
        blockTimestamp: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      });
      mockVerifyTransactionOnSepolia.mockResolvedValueOnce({
        status: 'VERIFIED',
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        blockNumber: 7771234,
        blockTimestamp: '2026-01-01T00:01:00.000Z',
        onChainHash: hash,
        onChainRecordType: 'AGREEMENT_TEXT',
        signerMatchesPlatform: true,
        message: 'Verified on Ethereum Sepolia',
      });

      const req = new NextRequest('http://localhost:3000/api/verify/public', {
        method: 'POST',
        body: JSON.stringify({ query: hash }),
        headers: { 'Content-Type': 'application/json' },
      });
      const res = await publicVerifyPost(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.found).toBe(true);
      expect(body.anchorStatus).toBe('CONFIRMED');
      expect(body.chain.status).toBe('VERIFIED');
      expect(mockPrisma.blockchainAnchor.updateMany).toHaveBeenCalledTimes(1);

      const serialized = JSON.stringify(body);
      for (const forbidden of ['icNumber', 'email', 'phone', 'bankAccount', 'address', 'tenantName', 'landlordName']) {
        expect(serialized).not.toContain(forbidden);
      }
    });

    it('verifies a direct txHash on Sepolia even when not present in DB', async () => {
      const hash = sha256('onchain-only');
      const txHash = `0x${'22'.repeat(32)}`;
      mockPrisma.blockchainAnchor.findFirst.mockResolvedValueOnce(null);
      mockPrisma.agreement.findFirst.mockResolvedValueOnce(null);
      mockVerifyTransactionOnSepolia.mockResolvedValueOnce({
        status: 'VERIFIED',
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        blockNumber: 8880001,
        blockTimestamp: '2026-02-01T00:00:00.000Z',
        onChainHash: hash,
        onChainRecordType: 'CONDITION_REPORT',
        signerMatchesPlatform: true,
        message: 'Valid RentalEase payload found',
      });

      const req = new NextRequest(`http://localhost:3000/api/verify/public?q=${txHash}`);
      const res = await publicVerifyGet(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.found).toBe(true);
      expect(body.recordType).toBe('CONDITION_REPORT');
      expect(body.payloadHash).toBe(hash);
    });

    it('falls back to legacy Agreement lookup when BlockchainAnchor row does not exist', async () => {
      const hash = sha256('legacy-agreement');
      const txHash = `0x${'33'.repeat(32)}`;
      mockPrisma.blockchainAnchor.findFirst.mockResolvedValueOnce(null);
      mockPrisma.agreement.findFirst.mockResolvedValueOnce({
        id: 'ag_legacy01',
        contentHash: hash,
        txHash,
        signedAt: new Date('2025-12-01T00:00:00.000Z'),
        createdAt: new Date('2025-11-30T00:00:00.000Z'),
      });
      mockVerifyTransactionOnSepolia.mockResolvedValueOnce({
        status: 'VERIFIED',
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        blockNumber: 7000123,
        blockTimestamp: '2025-12-01T00:01:00.000Z',
        onChainHash: hash,
        onChainRecordType: 'AGREEMENT_TEXT',
        signerMatchesPlatform: true,
        message: 'Verified',
      });

      const req = new NextRequest(`http://localhost:3000/api/verify/public?q=${hash}`);
      const res = await publicVerifyGet(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.found).toBe(true);
      expect(body.anchorStatus).toBe('LEGACY');
    });
  });

  describe('POST /api/agreements/[id]/verify-chain', () => {
    it('returns 401 when unauthenticated', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeUnauthorized());
      const req = new NextRequest('http://localhost:3000/api/agreements/ag-1/verify-chain', {
        method: 'POST',
      });
      const res = await agreementRetryPost(req, { params: Promise.resolve({ id: 'ag-1' }) });
      expect(res.status).toBe(401);
    });

    it('returns 409 for unsigned agreement without contentHash', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1'));
      mockPrisma.agreement.findFirst.mockResolvedValueOnce({
        id: 'ag-1',
        tenancyId: 't-1',
        contentHash: null,
        txHash: null,
        status: 'DRAFT',
      });
      const req = new NextRequest('http://localhost:3000/api/agreements/ag-1/verify-chain', {
        method: 'POST',
      });
      const res = await agreementRetryPost(req, { params: Promise.resolve({ id: 'ag-1' }) });
      expect(res.status).toBe(409);
    });

    it('creates and broadcasts an anchor on manual retry', async () => {
      const hash = sha256('signed-doc');
      const txHash = `0x${'44'.repeat(32)}`;
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1'));
      mockPrisma.agreement.findFirst.mockResolvedValueOnce({
        id: 'ag-1',
        tenancyId: 't-1',
        contentHash: hash,
        txHash: null,
        status: 'SIGNED',
      });
      mockPrisma.blockchainAnchor.findUnique.mockResolvedValueOnce(null);
      mockPrisma.blockchainAnchor.upsert.mockResolvedValueOnce({
        id: 'anc-1',
        tenancyId: 't-1',
        recordType: 'AGREEMENT_TEXT',
        entityId: 'ag-1',
        label: 'Digital Tenancy Agreement',
        payloadHash: hash,
        payloadPrefix: 'RentalEase:sha256:',
        txHash: null,
        status: 'PENDING',
      });
      mockAnchorRecordToBlockchain.mockResolvedValueOnce({
        txHash,
        signerAddress: '0x000000000000000000000000000000000000dEaD',
        payloadPrefix: 'RentalEase:sha256:',
      });
      mockPrisma.blockchainAnchor.update.mockResolvedValueOnce({
        id: 'anc-1',
        status: 'BROADCAST',
        txHash,
        lastError: null,
      });
      mockVerifyTransactionOnSepolia.mockResolvedValueOnce({
        status: 'PENDING',
        txHash,
        etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
        blockNumber: null,
        blockTimestamp: null,
        onChainHash: null,
        signerMatchesPlatform: null,
        message: 'Pending confirmation',
      });

      const req = new NextRequest('http://localhost:3000/api/agreements/ag-1/verify-chain', {
        method: 'POST',
      });
      const res = await agreementRetryPost(req, { params: Promise.resolve({ id: 'ag-1' }) });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.txHash).toBe(txHash);
    });
  });

  describe('/api/tenancies/[id]/anchors', () => {
    it('returns 401 when unauthenticated and 404 for unrelated users', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeUnauthorized());
      const r1 = await anchorsGet(
        new NextRequest('http://localhost:3000/api/tenancies/t-1/anchors'),
        { params: Promise.resolve({ id: 't-1' }) },
      );
      expect(r1.status).toBe(401);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('stranger-9', 'TENANT'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce(null);
      const r2 = await anchorsGet(
        new NextRequest('http://localhost:3000/api/tenancies/t-1/anchors'),
        { params: Promise.resolve({ id: 't-1' }) },
      );
      expect(r2.status).toBe(404);
    });

    it('detects database tampering when verifying an anchor record', async () => {
      const originalHash = sha256('original-text');
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce({
        id: 't-1',
        agreement: { id: 'ag-1', contentHash: originalHash, txHash: null },
      });
      mockPrisma.blockchainAnchor.findFirst.mockResolvedValueOnce({
        id: 'anc-1',
        tenancyId: 't-1',
        recordType: 'AGREEMENT_TEXT',
        entityId: 'ag-1',
        label: 'Digital Tenancy Agreement',
        payloadHash: originalHash,
        txHash: null,
        network: 'sepolia',
        status: 'PENDING',
        blockNumber: null,
        blockTimestamp: null,
        signerAddress: null,
        attempts: 1,
        lastAttemptAt: null,
        lastError: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      });
      mockPrisma.agreement.findUnique.mockResolvedValueOnce({
        rawContent: 'TAMPERED-TEXT',
      });
      mockPrisma.blockchainAnchor.findUnique.mockResolvedValueOnce({
        id: 'anc-1',
        tenancyId: 't-1',
        recordType: 'AGREEMENT_TEXT',
        entityId: 'ag-1',
        label: 'Digital Tenancy Agreement',
        payloadHash: originalHash,
        txHash: null,
        network: 'sepolia',
        status: 'PENDING',
        blockNumber: null,
        blockTimestamp: null,
        signerAddress: null,
        attempts: 1,
        lastAttemptAt: null,
        lastError: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      });

      const res = await anchorsPost(
        new NextRequest('http://localhost:3000/api/tenancies/t-1/anchors', {
          method: 'POST',
          body: JSON.stringify({ action: 'verify', anchorId: 'anc-1' }),
          headers: { 'Content-Type': 'application/json' },
        }),
        { params: Promise.resolve({ id: 't-1' }) },
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.dbIntegrityValid).toBe(false);
    });
  });

  describe('GET /api/tenancies/[id]/evidence-bundle', () => {
    const sampleTenancy = {
      id: 't_bundle01',
      status: 'ACTIVE',
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
      monthlyRent: 1800,
      depositAmount: 3600,
      leasePartyType: 'INDIVIDUAL',
      companyName: null,
      tenant: { name: 'Siti Nurhaliza', icNumber: '960823-10-5432' },
      room: {
        label: 'Master Room',
        property: {
          address: 'Unit A-12-03',
          city: 'Kuala Lumpur',
          state: 'Wilayah Persekutuan',
          postcode: '50480',
          landlord: { name: 'Ahmad Razak', icNumber: '850412-14-5671' },
        },
      },
      agreement: {
        id: 'ag_01',
        status: 'SIGNED',
        signedAt: new Date('2025-12-28T04:15:00.000Z'),
        contentHash: sha256('sample-ag'),
        txHash: `0x${'55'.repeat(32)}`,
        createdAt: new Date('2025-12-27T00:00:00.000Z'),
      },
      blockchainAnchors: [
        {
          id: 'anc_01',
          recordType: 'AGREEMENT_TEXT',
          entityId: 'ag_01',
          label: 'Digital Tenancy Agreement',
          payloadHash: sha256('sample-ag'),
          txHash: `0x${'55'.repeat(32)}`,
          network: 'sepolia',
          status: 'CONFIRMED',
          blockNumber: 7770001,
          blockTimestamp: new Date('2025-12-28T04:16:00.000Z'),
          createdAt: new Date('2025-12-28T04:15:00.000Z'),
        },
      ],
      conditionReports: [
        {
          id: 'cr_in',
          type: 'MOVE_IN',
          status: 'ACCEPTED',
          electricityMeterKwh: 1420.5,
          waterMeterM3: 312.8,
          reviewedAt: new Date('2026-01-01T05:30:00.000Z'),
          photos: [
            {
              id: 'ph_1',
              room: 'Master',
              capturedAt: new Date('2026-01-01T02:00:00.000Z'),
              cameraModel: 'Pixel 9',
              fileSha256: sha256('img-1'),
            },
          ],
        },
        {
          id: 'cr_out',
          type: 'MOVE_OUT',
          status: 'ACCEPTED',
          electricityMeterKwh: 1620.5,
          waterMeterM3: 322.8,
          reviewedAt: new Date('2026-12-30T05:30:00.000Z'),
          photos: [],
        },
      ],
      rentPayments: [
        {
          id: 'pay_01',
          dueDate: new Date('2026-01-01T00:00:00.000Z'),
          paidDate: new Date('2026-01-01T03:00:00.000Z'),
          amount: 1800,
          status: 'PAID',
        },
      ],
      depositRefund: {
        id: 'ref_01',
        status: 'PAID',
        originalAmount: 3600,
        refundAmount: 3350,
        paidAt: new Date('2027-01-05T00:00:00.000Z'),
        paidProofSha256: sha256('refund-slip'),
        deductions: [
          {
            reason: 'Wall touch-up',
            amount: 250,
            status: 'ACCEPTED',
            tenantDisputeNote: null,
          },
        ],
      },
    };

    it('returns 401 unauthenticated and 404 for unrelated user', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeUnauthorized());
      const r1 = await evidenceBundleGet(
        new NextRequest('http://localhost:3000/api/tenancies/t_bundle01/evidence-bundle'),
        { params: Promise.resolve({ id: 't_bundle01' }) },
      );
      expect(r1.status).toBe(401);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('stranger-1', 'TENANT'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce(null);
      const r2 = await evidenceBundleGet(
        new NextRequest('http://localhost:3000/api/tenancies/t_bundle01/evidence-bundle'),
        { params: Promise.resolve({ id: 't_bundle01' }) },
      );
      expect(r2.status).toBe(404);
    });

    it('exports a PDPA-redacted JSON manifest with masked ICs and meter deltas', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce(sampleTenancy);

      const res = await evidenceBundleGet(
        new NextRequest(
          'http://localhost:3000/api/tenancies/t_bundle01/evidence-bundle?format=json',
        ),
        { params: Promise.resolve({ id: 't_bundle01' }) },
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');

      const body = await res.json();
      expect(body.tenancySummary.landlordMaskedIc).toBe('******-**-5671');
      expect(body.tenancySummary.tenantMaskedIc).toBe('******-**-5432');
      expect(JSON.stringify(body)).not.toContain('850412-14-5671');
      expect(JSON.stringify(body)).not.toContain('960823-10-5432');
      expect(body.meterDeltas.electricDelta).toBe(200);
      expect(body.meterDeltas.waterDelta).toBe(10);
      expect(body.manifestSha256).toMatch(/^[a-f0-9]{64}$/);
    });

    it('renders a real PDF Evidence Bundle dossier with %PDF- magic bytes', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce(sampleTenancy);

      const res = await evidenceBundleGet(
        new NextRequest('http://localhost:3000/api/tenancies/t_bundle01/evidence-bundle'),
        { params: Promise.resolve({ id: 't_bundle01' }) },
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/pdf');
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');

      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(bytes.length).toBeGreaterThan(500);
      const header = Buffer.from(bytes.slice(0, 5)).toString('ascii');
      expect(header).toBe('%PDF-');
    });
  });
});
