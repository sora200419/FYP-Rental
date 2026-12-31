import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireActiveSession,
  mockGetAssetAccessUrl,
  mockProxyPrivateAsset,
  mockDeletePropertyPhoto,
  mockCreateNotification,
  mockSendPaymentApprovedEmail,
  mockLogAudit,
  mockTx,
  mockPrisma,
} = vi.hoisted(() => ({
  mockRequireActiveSession: vi.fn(),
  mockGetAssetAccessUrl: vi.fn(),
  mockProxyPrivateAsset: vi.fn(),
  mockDeletePropertyPhoto: vi.fn(),
  mockCreateNotification: vi.fn(),
  mockSendPaymentApprovedEmail: vi.fn(),
  mockLogAudit: vi.fn(),
  mockTx: {
    $queryRaw: vi.fn(),
    property: {
      findFirst: vi.fn(),
      delete: vi.fn(),
    },
    room: {
      deleteMany: vi.fn(),
      update: vi.fn(),
    },
    tenancy: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    depositProof: {
      deleteMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  },
  mockPrisma: {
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
    },
    agreement: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    rentPayment: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    notification: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/lib/authz', () => ({ requireActiveSession: mockRequireActiveSession }));
vi.mock('@/lib/cloudinary', () => ({
  getAssetAccessUrl: mockGetAssetAccessUrl,
  deletePropertyPhoto: mockDeletePropertyPhoto,
  deletePaymentProof: vi.fn().mockResolvedValue(undefined),
  deletePrivateAsset: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/privateFileResponse', () => ({
  proxyPrivateAsset: mockProxyPrivateAsset,
}));
vi.mock('@/lib/notifications', () => ({
  createNotification: mockCreateNotification,
}));
vi.mock('@/lib/email', () => ({
  sendPaymentApprovedEmail: mockSendPaymentApprovedEmail,
  sendPaymentRejectedEmail: vi.fn(),
  sendAgreementReadyEmail: vi.fn(),
  sendRentDueSoonEmail: vi.fn(),
  sendRentOverdueEmail: vi.fn(),
  sendStampDutyDeadlineEmail: vi.fn(),
  sendTenancyEndingSoonEmail: vi.fn(),
}));
vi.mock('@/lib/audit', () => ({
  logAudit: mockLogAudit,
  getIp: () => '127.0.0.1',
}));
vi.mock('@/lib/blockchainAnchors', () => ({
  processPendingAnchorsForCron: vi.fn().mockResolvedValue({ retried: 0, confirmed: 0 }),
}));

import { GET as duitNowQrGet } from '@/app/api/files/duitnow-qr/[landlordId]/route';
import { PATCH as finalizePatch } from '@/app/api/agreements/[id]/finalize/route';
import { DELETE as propertyDelete } from '@/app/api/properties/[id]/route';
import { PATCH as paymentVerifyPatch } from '@/app/api/payments/[id]/verify/route';
import { GET as cronGet } from '@/app/api/cron/expire-tenancies/route';
import { PATCH as adminUserRevokePatch } from '@/app/api/admin/users/[id]/revoke/route';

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

describe('Extreme polish API route guarantees', () => {
  const originalCronSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (arg: ((tx: typeof mockTx) => unknown) | Promise<unknown>[]) =>
        Array.isArray(arg) ? Promise.all(arg) : arg(mockTx),
    );
    mockDeletePropertyPhoto.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue(undefined);
    mockSendPaymentApprovedEmail.mockResolvedValue(undefined);
    mockLogAudit.mockResolvedValue(undefined);
    mockPrisma.user.update.mockResolvedValue({});
    mockPrisma.kycSubmission.updateMany.mockResolvedValue({ count: 1 });
    mockTx.auditLog.create.mockResolvedValue({ id: 'audit-1' });
    mockTx.tenancy.count.mockResolvedValue(0);
    mockTx.room.update.mockResolvedValue({});
  });

  afterEach(() => {
    process.env.CRON_SECRET = originalCronSecret;
    vi.useRealTimers();
  });

  describe('serveAuthorizedPrivateFile zero-trust ETag handling', () => {
    it('rejects unauthenticated requests with 401 even when If-None-Match is *', async () => {
      mockRequireActiveSession.mockResolvedValue(makeUnauthorized());
      const req = new NextRequest('http://localhost/api/files/duitnow-qr/landlord-1', {
        headers: { 'if-none-match': '*' },
      });

      const res = await duitNowQrGet(req, {
        params: Promise.resolve({ landlordId: 'landlord-1' }),
      });

      expect(res.status).toBe(401);
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
      expect(mockGetAssetAccessUrl).not.toHaveBeenCalled();
      expect(mockProxyPrivateAsset).not.toHaveBeenCalled();
    });

    it('returns deterministic ETag on 200 and short-circuits matching If-None-Match with 304', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'landlord-1',
        role: 'LANDLORD',
        duitNowQrUrl: 'https://res.cloudinary.com/demo/image/authenticated/qr.png',
        duitNowQrPublicId: 'rentalease/duitnow-qr/abc',
      });
      mockGetAssetAccessUrl.mockReturnValue('https://signed.example/qr.png');
      mockProxyPrivateAsset.mockResolvedValue(
        new NextResponse(Buffer.from('png-bytes'), {
          status: 200,
          headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' },
        }),
      );

      const firstRes = await duitNowQrGet(
        new NextRequest('http://localhost/api/files/duitnow-qr/landlord-1'),
        { params: Promise.resolve({ landlordId: 'landlord-1' }) },
      );

      expect(firstRes.status).toBe(200);
      const etag = firstRes.headers.get('etag');
      expect(etag).toMatch(/^"priv-[a-f0-9]{32}"$/);
      expect(mockGetAssetAccessUrl).toHaveBeenCalledTimes(1);
      expect(mockProxyPrivateAsset).toHaveBeenCalledTimes(1);

      vi.clearAllMocks();
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'landlord-1',
        role: 'LANDLORD',
        duitNowQrUrl: 'https://res.cloudinary.com/demo/image/authenticated/qr.png',
        duitNowQrPublicId: 'rentalease/duitnow-qr/abc',
      });

      const secondRes = await duitNowQrGet(
        new NextRequest('http://localhost/api/files/duitnow-qr/landlord-1', {
          headers: { 'if-none-match': etag! },
        }),
        { params: Promise.resolve({ landlordId: 'landlord-1' }) },
      );

      expect(secondRes.status).toBe(304);
      expect(secondRes.headers.get('etag')).toBe(etag);
      expect(secondRes.headers.get('cache-control')).toBe('private, no-cache');
      expect(mockGetAssetAccessUrl).not.toHaveBeenCalled();
      expect(mockProxyPrivateAsset).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /api/agreements/[id]/finalize', () => {
    it('rejects finalizing an agreement on an ACTIVE tenancy with 409', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.agreement.findUnique.mockResolvedValue({
        id: 'ag-1',
        status: 'DRAFT',
        rawContent: 'Tenancy agreement text',
        changeRequests: [],
        tenancy: {
          id: 'ten-1',
          status: 'ACTIVE',
          depositStatus: 'PAID',
          depositAmount: 3000,
          leasePartyType: 'INDIVIDUAL',
          companyName: null,
          authorizedSignatoryIC: null,
          authorizedSignatoryName: null,
          authorizedSignatoryUser: null,
          tenant: { id: 'tenant-1', name: 'Aina', email: 'aina@test.local', icNumber: '900101010101' },
          agreementPreferences: { isComplete: true },
          room: {
            property: {
              landlordId: 'landlord-1',
              address: '10 Jalan Ampang',
              landlord: { icNumber: '800101010101' },
            },
          },
        },
      });

      const req = new Request('http://localhost/api/agreements/ag-1/finalize', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          reviewedRedFlags: true,
          confirmedTerms: {
            startDate: '2026-03-01',
            endDate: '2027-02-28',
            monthlyRent: 1500,
            depositAmount: 3000,
          },
        }),
      });

      const res = await finalizePatch(req, { params: Promise.resolve({ id: 'ag-1' }) });
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toMatch(/already active/i);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /api/properties/[id]', () => {
    it('deletes property and rooms atomically with FOR UPDATE lock and cleans up photos post-commit', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      mockTx.$queryRaw.mockResolvedValue([{ id: 'prop-1' }]);
      mockTx.property.findFirst.mockResolvedValue({
        id: 'prop-1',
        landlordId: 'landlord-1',
        photos: [{ publicId: 'photo-a' }, { publicId: 'photo-b' }],
        rooms: [{ id: 'room-1', label: 'Master', tenancies: [] }],
      });
      mockTx.room.deleteMany.mockResolvedValue({ count: 1 });
      mockTx.property.delete.mockResolvedValue({ id: 'prop-1' });

      const req = new NextRequest('http://localhost/api/properties/prop-1', { method: 'DELETE' });
      const res = await propertyDelete(req, { params: Promise.resolve({ id: 'prop-1' }) });

      expect(res.status).toBe(200);
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockTx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(mockTx.auditLog.create).toHaveBeenCalledTimes(2);
      expect(mockTx.auditLog.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({ action: 'ROOM_DELETED', entityId: 'room-1' }),
        }),
      );
      expect(mockTx.auditLog.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          data: expect.objectContaining({ action: 'PROPERTY_DELETED', entityId: 'prop-1' }),
        }),
      );
      expect(mockTx.room.deleteMany).toHaveBeenCalledWith({ where: { propertyId: 'prop-1' } });
      expect(mockTx.property.delete).toHaveBeenCalledWith({ where: { id: 'prop-1' } });
      expect(mockDeletePropertyPhoto).toHaveBeenCalledWith('photo-a');
      expect(mockDeletePropertyPhoto).toHaveBeenCalledWith('photo-b');
    });

    it('returns 409 when any room has tenancy records and skips photo deletion', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      mockTx.$queryRaw.mockResolvedValue([{ id: 'prop-1' }]);
      mockTx.property.findFirst.mockResolvedValue({
        id: 'prop-1',
        landlordId: 'landlord-1',
        photos: [{ publicId: 'photo-a' }],
        rooms: [{ id: 'room-1', label: 'Master', tenancies: [{ id: 'ten-1' }] }],
      });

      const req = new NextRequest('http://localhost/api/properties/prop-1', { method: 'DELETE' });
      const res = await propertyDelete(req, { params: Promise.resolve({ id: 'prop-1' }) });

      expect(res.status).toBe(409);
      expect(mockTx.property.delete).not.toHaveBeenCalled();
      expect(mockDeletePropertyPhoto).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /api/payments/[id]/verify', () => {
    it('notifies and emails the corporate authorizedSignatoryUser with UTC month label', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.rentPayment.findUnique.mockResolvedValue({
        id: 'pay-1',
        status: 'UNDER_REVIEW',
        amount: 2400,
        dueDate: new Date('2026-03-01T00:00:00.000Z'),
        tenancy: {
          leasePartyType: 'CORPORATE',
          tenant: { id: 'corp-acct', name: 'Acme Sdn Bhd', email: 'corp@acme.my' },
          authorizedSignatoryUser: {
            id: 'sig-1',
            name: 'Daniel Tan',
            email: 'daniel@acme.my',
          },
          room: {
            property: { landlordId: 'landlord-1', address: '88 Jalan Tun Razak' },
          },
        },
      });
      mockPrisma.rentPayment.updateMany.mockResolvedValue({ count: 1 });

      const req = new Request('http://localhost/api/payments/pay-1/verify', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'APPROVE' }),
      });

      const res = await paymentVerifyPatch(req, { params: Promise.resolve({ id: 'pay-1' }) });
      expect(res.status).toBe(200);
      expect(mockCreateNotification).toHaveBeenCalledWith(
        'sig-1',
        'PAYMENT_APPROVED',
        'Payment approved',
        expect.stringContaining('88 Jalan Tun Razak'),
        '/dashboard/tenant/payments',
      );
      await Promise.resolve();
      await Promise.resolve();
      expect(mockSendPaymentApprovedEmail).toHaveBeenCalledWith(
        'daniel@acme.my',
        'Daniel Tan',
        '2400.00',
        'March 2026',
      );
    });
  });

  describe('GET /api/cron/expire-tenancies', () => {
    it('batches notification de-duplication via findMany and expires stale PENDING tenancies with actorId null', async () => {
      process.env.CRON_SECRET = 'test-cron-secret';
      const now = new Date('2026-06-01T01:00:00.000Z');
      vi.useFakeTimers();
      vi.setSystemTime(now);

      mockPrisma.tenancy.findMany
        // 1. ACTIVE expired
        .mockResolvedValueOnce([])
        // 2a. stale INVITED
        .mockResolvedValueOnce([])
        // 2b. stale PENDING (>60d)
        .mockResolvedValueOnce([
          {
            id: 'pend-1',
            tenantId: 'tenant-9',
            room: {
              label: 'Single Room',
              property: { landlordId: 'landlord-9', address: '12 Jalan Bangsar' },
            },
          },
        ])
        // 3a. ending in 30d
        .mockResolvedValueOnce([
          {
            id: 'ten-30',
            tenantId: 'tenant-30',
            room: {
              property: {
                address: '5 Jalan Bukit',
                landlord: { id: 'landlord-30', name: 'Lim', email: 'lim@test.local' },
              },
            },
            tenant: { name: 'Ali', email: 'ali@test.local' },
          },
        ])
        // 3b. ending in 7d
        .mockResolvedValueOnce([]);

      // 4. pending anchors skipped by mock; 5. due soon; 6. overdue; 7. unstamped
      mockPrisma.rentPayment.findMany.mockResolvedValue([]);
      mockPrisma.agreement.findMany.mockResolvedValue([]);
      mockPrisma.notification.findMany.mockResolvedValue([]);

      mockTx.$queryRaw.mockResolvedValue([{ id: 'pend-1' }]);
      mockTx.tenancy.findUnique.mockResolvedValue({
        status: 'PENDING',
        depositStatus: 'PENDING',
        depositAmount: 1500,
        roomId: 'room-9',
        room: { propertyId: 'prop-9', property: { landlordId: 'landlord-9' } },
        agreement: { status: 'DRAFT', signatureProofs: [] },
        depositProofs: [],
      });
      mockTx.depositProof.deleteMany.mockResolvedValue({ count: 0 });
      mockTx.tenancy.delete.mockResolvedValue({ id: 'pend-1' });

      const req = new NextRequest('http://localhost/api/cron/expire-tenancies', {
        headers: { authorization: 'Bearer test-cron-secret' },
      });
      const res = await cronGet(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.expiredPending).toBe(1);
      expect(mockPrisma.notification.findMany).toHaveBeenCalled();
      expect(mockPrisma.notification.findFirst).not.toHaveBeenCalled();
      expect(mockTx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorId: null,
            action: 'TENANCY_PENDING_EXPIRED',
            entityId: 'pend-1',
          }),
        }),
      );
    });
  });

  describe('PATCH /api/admin/users/[id]/revoke', () => {
    it('revokes a verified user, marks APPROVED KYC rejected, logs audit, and notifies the user', async () => {
      mockRequireActiveSession.mockResolvedValue(makeAuthOk('admin-1', 'ADMIN'));
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'landlord-2',
        role: 'LANDLORD',
        name: 'Razak',
        isVerified: true,
        deletedAt: null,
      });

      const req = new NextRequest('http://localhost/api/admin/users/landlord-2/revoke', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: 'Blurry MyKad copy — please resubmit.' }),
      });
      const res = await adminUserRevokePatch(req, {
        params: Promise.resolve({ id: 'landlord-2' }),
      });

      expect(res.status).toBe(200);
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: 'landlord-2' },
        data: {
          isVerified: false,
          kycRejectedReason: 'Blurry MyKad copy — please resubmit.',
        },
      });
      expect(mockPrisma.kycSubmission.updateMany).toHaveBeenCalledWith({
        where: { userId: 'landlord-2', status: 'APPROVED' },
        data: {
          status: 'REJECTED',
          rejectedReason: 'Blurry MyKad copy — please resubmit.',
        },
      });
      expect(mockLogAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'admin-1',
          action: 'USER_VERIFICATION_REVOKED',
          entityId: 'landlord-2',
        }),
      );
      expect(mockCreateNotification).toHaveBeenCalledWith(
        'landlord-2',
        'ACCOUNT_VERIFICATION_REVOKED',
        'Identity verification revoked',
        expect.stringContaining('Blurry MyKad copy'),
        '/dashboard/kyc',
      );
    });
  });
});
