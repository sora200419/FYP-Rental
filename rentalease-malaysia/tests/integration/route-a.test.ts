import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireActiveSession,
  mockEnforceLimit,
  mockUploadStampCertificate,
  mockDeletePrivateAsset,
  mockGetAssetAccessUrl,
  mockProxyPrivateAsset,
  mockLogAudit,
  mockCreateNotification,
  mockPrisma,
} = vi.hoisted(() => ({
  mockRequireActiveSession: vi.fn(),
  mockEnforceLimit: vi.fn(),
  mockUploadStampCertificate: vi.fn(),
  mockDeletePrivateAsset: vi.fn(),
  mockGetAssetAccessUrl: vi.fn(),
  mockProxyPrivateAsset: vi.fn(),
  mockLogAudit: vi.fn(),
  mockCreateNotification: vi.fn(),
  mockPrisma: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    rentPayment: {
      findMany: vi.fn(),
    },
    agreement: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    blockchainAnchor: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/lib/authz', () => ({ requireActiveSession: mockRequireActiveSession }));
vi.mock('@/lib/ratelimit', () => ({
  enforceLimit: mockEnforceLimit,
  passwordChangeRateLimit: { kind: 'passwordChange' },
  pdfDownloadRateLimit: { kind: 'pdf' },
  uploadRateLimit: { kind: 'upload' },
  withDistributedLock: async (_k: string, _ttl: number, fn: () => unknown) => fn(),
}));
vi.mock('@/lib/cloudinary', () => ({
  uploadStampCertificate: mockUploadStampCertificate,
  deletePrivateAsset: mockDeletePrivateAsset,
  getAssetAccessUrl: mockGetAssetAccessUrl,
}));
vi.mock('@/lib/privateFileResponse', () => ({
  proxyPrivateAsset: mockProxyPrivateAsset,
}));
vi.mock('@/lib/audit', () => ({
  logAudit: mockLogAudit,
  getIp: () => '127.0.0.1',
}));
vi.mock('@/lib/notifications', () => ({
  createNotification: mockCreateNotification,
}));
vi.mock('@/lib/blockchain', () => ({
  isSepoliaConfigured: () => false,
  buildOnChainPayload: (hash: string, recordType = 'STAMP_CERTIFICATE') => ({
    prefix: `RentalEase:v1:${recordType}:sha256:`,
    message: `RentalEase:v1:${recordType}:sha256:${hash}`,
  }),
  anchorRecordToBlockchain: vi.fn(),
  verifyTransactionOnSepolia: vi.fn(),
}));
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return {
    ...actual,
    after: (fn: () => unknown) => {
      void fn();
    },
  };
});

import { POST as changePasswordPost } from '@/app/api/profile/change-password/route';
import { GET as exportCsvGet } from '@/app/api/landlord/payments/export/route';
import { POST as uploadStampPost } from '@/app/api/agreements/[id]/stamp-certificate/route';
import { GET as streamStampGet } from '@/app/api/files/stamp-certificates/[agreementId]/route';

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

describe('Route A: API Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnforceLimit.mockResolvedValue({ allowed: true });
    mockLogAudit.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue(undefined);
    mockDeletePrivateAsset.mockResolvedValue(undefined);
    mockGetAssetAccessUrl.mockReturnValue('https://signed.example/stamp.pdf');
    mockProxyPrivateAsset.mockResolvedValue(
      new NextResponse(new Uint8Array([37, 80, 68, 70, 45]), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Cache-Control': 'private, no-store',
        },
      }),
    );
  });

  describe('POST /api/profile/change-password', () => {
    it('returns 401 when unauthenticated', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeUnauthorized());
      const req = new NextRequest('http://localhost:3000/api/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: { 'Content-Type': 'application/json' },
      });
      const res = await changePasswordPost(req);
      expect(res.status).toBe(401);
    });

    it('rejects wrong current password and identical new password', async () => {
      const oldHash = await bcrypt.hash('OldStrongPass123!', 4);
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('u-1', 'TENANT'));
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'u-1',
        password: oldHash,
        passwordChangedAt: null,
      });

      const wrongReq = new NextRequest('http://localhost:3000/api/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: 'WrongPassword123!',
          newPassword: 'NewStrongPass456!',
          confirmPassword: 'NewStrongPass456!',
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      const wrongRes = await changePasswordPost(wrongReq);
      expect(wrongRes.status).toBe(400);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('u-1', 'TENANT'));
      const sameReq = new NextRequest('http://localhost:3000/api/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: 'OldStrongPass123!',
          newPassword: 'OldStrongPass123!',
          confirmPassword: 'OldStrongPass123!',
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      const sameRes = await changePasswordPost(sameReq);
      expect(sameRes.status).toBe(400);
    });

    it('updates passwordHash, bumps passwordChangedAt, and writes audit log', async () => {
      const oldHash = await bcrypt.hash('OldStrongPass123!', 4);
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('u-1', 'LANDLORD'));
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'u-1',
        password: oldHash,
        passwordChangedAt: null,
      });
      mockPrisma.user.update.mockResolvedValueOnce({ id: 'u-1' });

      const req = new NextRequest('http://localhost:3000/api/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: 'OldStrongPass123!',
          newPassword: 'NewStrongPass456!',
          confirmPassword: 'NewStrongPass456!',
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      const res = await changePasswordPost(req);
      expect(res.status).toBe(200);
      expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
      const updateArgs = mockPrisma.user.update.mock.calls[0][0];
      expect(updateArgs.data.passwordChangedAt).toBeInstanceOf(Date);
      expect(await bcrypt.compare('NewStrongPass456!', updateArgs.data.password)).toBe(true);
      expect(mockLogAudit).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET /api/landlord/payments/export', () => {
    it('returns 401 unauthenticated and 403 for tenant', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeUnauthorized());
      const r1 = await exportCsvGet(
        new NextRequest('http://localhost:3000/api/landlord/payments/export'),
      );
      expect(r1.status).toBe(401);

      mockRequireActiveSession.mockResolvedValueOnce({
        ok: false as const,
        response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
      });
      const r2 = await exportCsvGet(
        new NextRequest('http://localhost:3000/api/landlord/payments/export'),
      );
      expect(r2.status).toBe(403);
    });

    it('exports UTF-8 BOM CSV with formula neutralization for landlord', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.rentPayment.findMany.mockResolvedValueOnce([
        {
          id: 'pay_00001234',
          dueDate: new Date('2026-01-01T00:00:00.000Z'),
          paidDate: new Date('2026-01-02T04:00:00.000Z'),
          amount: 1800,
          status: 'PAID',
          tenancy: {
            status: 'ACTIVE',
            terminatedAt: null,
            monthlyRent: 1800,
            leasePartyType: 'INDIVIDUAL',
            companyName: null,
            tenant: { name: '=SUM(A1:A9)' },
            room: {
              label: 'Master Room',
              property: { address: 'Unit A-1', city: 'KL', state: 'WP' },
            },
          },
        },
      ]);

      const res = await exportCsvGet(
        new NextRequest('http://localhost:3000/api/landlord/payments/export?year=2026'),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/csv');
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');

      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const text = Buffer.from(bytes).toString('utf8');
      expect(text).toContain("'=SUM(A1:A9)");
      expect(text).toContain('Total Collected (PAID),,,,,,,,,,1800.00');
    });
  });

  describe('LHDN stamp certificate upload & private streaming proxy', () => {
    it('rejects draft agreements with 409 on upload', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.agreement.findFirst.mockResolvedValueOnce({
        id: 'ag-1',
        tenancyId: 't-1',
        status: 'DRAFT',
        signedAt: null,
        stampCertificateUrl: null,
        stampCertificatePublicId: null,
        tenancy: {
          tenantId: 'tenant-1',
          room: { property: { landlordId: 'landlord-1', address: 'Unit 1' } },
        },
      });

      const res = await uploadStampPost(
        new NextRequest('http://localhost:3000/api/agreements/ag-1/stamp-certificate', {
          method: 'POST',
        }),
        { params: Promise.resolve({ id: 'ag-1' }) },
      );
      expect(res.status).toBe(409);
    });

    it('uploads a valid PDF stamp certificate, computes SHA-256, and queues anchor', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.agreement.findFirst.mockResolvedValueOnce({
        id: 'ag-1',
        tenancyId: 't-1',
        status: 'SIGNED',
        signedAt: new Date('2026-01-01T00:00:00.000Z'),
        stampCertificateUrl: null,
        stampCertificatePublicId: null,
        tenancy: {
          tenantId: 'tenant-1',
          room: { property: { landlordId: 'landlord-1', address: 'Unit 1' } },
        },
      });
      mockUploadStampCertificate.mockResolvedValueOnce({
        url: 'https://res.cloudinary.com/demo/image/authenticated/s--x--/v1/rentalease/stamp-certificates/abc.pdf',
        publicId: 'rentalease/stamp-certificates/abc',
      });
      mockPrisma.agreement.update.mockResolvedValueOnce({ id: 'ag-1' });
      mockPrisma.blockchainAnchor.findUnique.mockResolvedValueOnce(null);
      mockPrisma.blockchainAnchor.upsert.mockResolvedValueOnce({
        id: 'anc-stamp-1',
        status: 'PENDING',
        txHash: null,
      });
      mockPrisma.blockchainAnchor.update.mockResolvedValueOnce({
        id: 'anc-stamp-1',
        status: 'PENDING',
        txHash: null,
      });

      const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF', 'ascii');
      const formData = new FormData();
      formData.append(
        'file',
        new File([pdfBytes], 'lhdn-cert.pdf', { type: 'application/pdf' }),
      );
      formData.append('reference', 'MYT-2026-999');
      formData.append('dutyPaidAmount', '96.00');

      const res = await uploadStampPost(
        new NextRequest('http://localhost:3000/api/agreements/ag-1/stamp-certificate', {
          method: 'POST',
          body: formData,
        }),
        { params: Promise.resolve({ id: 'ag-1' }) },
      );
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.fileSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(body.certificateUrl).toBe('/api/files/stamp-certificates/ag-1');
    });

    it('blocks unrelated users and streams certificate to authorized party', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('stranger-9', 'TENANT'));
      mockPrisma.agreement.findUnique.mockResolvedValueOnce({
        stampCertificateUrl:
          'https://res.cloudinary.com/demo/image/authenticated/s--x--/v1/rentalease/stamp-certificates/abc.pdf',
        stampCertificatePublicId: 'rentalease/stamp-certificates/abc',
        tenancy: {
          tenantId: 'tenant-1',
          authorizedSignatoryUserId: null,
          room: { property: { landlordId: 'landlord-1' } },
        },
      });
      const blocked = await streamStampGet(
        new NextRequest('http://localhost:3000/api/files/stamp-certificates/ag-1'),
        { params: Promise.resolve({ agreementId: 'ag-1' }) },
      );
      expect(blocked.status).toBe(404);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.agreement.findUnique.mockResolvedValueOnce({
        stampCertificateUrl:
          'https://res.cloudinary.com/demo/image/authenticated/s--x--/v1/rentalease/stamp-certificates/abc.pdf',
        stampCertificatePublicId: 'rentalease/stamp-certificates/abc',
        tenancy: {
          tenantId: 'tenant-1',
          authorizedSignatoryUserId: null,
          room: { property: { landlordId: 'landlord-1' } },
        },
      });
      const allowed = await streamStampGet(
        new NextRequest('http://localhost:3000/api/files/stamp-certificates/ag-1'),
        { params: Promise.resolve({ agreementId: 'ag-1' }) },
      );
      expect(allowed.status).toBe(200);
      expect(allowed.headers.get('cache-control')).toBe('private, no-store');
    });
  });
});
