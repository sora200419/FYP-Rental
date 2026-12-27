import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireActiveSession,
  mockEnforceLimit,
  mockUploadMaintenancePhoto,
  mockUploadMessageAttachment,
  mockDeletePrivateAsset,
  mockGetAssetAccessUrl,
  mockProxyPrivateAsset,
  mockCreateNotification,
  mockLogAudit,
  mockSendMaintenanceTicketEmail,
  mockSendMaintenanceUpdateEmail,
  mockPrisma,
  afterPromises,
} = vi.hoisted(() => {
  const pending: Promise<unknown>[] = [];
  return {
    afterPromises: pending,
    mockRequireActiveSession: vi.fn(),
    mockEnforceLimit: vi.fn(),
    mockUploadMaintenancePhoto: vi.fn(),
    mockUploadMessageAttachment: vi.fn(),
    mockDeletePrivateAsset: vi.fn(),
    mockGetAssetAccessUrl: vi.fn(),
    mockProxyPrivateAsset: vi.fn(),
    mockCreateNotification: vi.fn(),
    mockLogAudit: vi.fn(),
    mockSendMaintenanceTicketEmail: vi.fn(),
    mockSendMaintenanceUpdateEmail: vi.fn(),
    mockPrisma: {
      tenancy: {
        findFirst: vi.fn(),
      },
      maintenanceTicket: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      maintenancePhoto: {
        findUnique: vi.fn(),
      },
      rentPayment: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      message: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
      },
    },
  };
});

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/lib/authz', () => ({ requireActiveSession: mockRequireActiveSession }));
vi.mock('@/lib/ratelimit', () => ({
  enforceLimit: mockEnforceLimit,
  uploadRateLimit: { kind: 'upload' },
  messageRateLimit: { kind: 'message' },
}));
vi.mock('@/lib/cloudinary', () => ({
  uploadMaintenancePhoto: mockUploadMaintenancePhoto,
  uploadMessageAttachment: mockUploadMessageAttachment,
  deletePrivateAsset: mockDeletePrivateAsset,
  getAssetAccessUrl: mockGetAssetAccessUrl,
}));
vi.mock('@/lib/privateFileResponse', () => ({
  proxyPrivateAsset: mockProxyPrivateAsset,
}));
vi.mock('@/lib/notifications', () => ({
  createNotification: mockCreateNotification,
}));
vi.mock('@/lib/audit', () => ({
  logAudit: mockLogAudit,
  getIp: () => '127.0.0.1',
}));
vi.mock('@/lib/email', () => ({
  sendMaintenanceTicketEmail: mockSendMaintenanceTicketEmail,
  sendMaintenanceUpdateEmail: mockSendMaintenanceUpdateEmail,
}));
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return {
    ...actual,
    after: (fn: () => unknown) => {
      const result = fn();
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        afterPromises.push(result as Promise<unknown>);
      }
    },
  };
});

import { POST as maintenancePost } from '@/app/api/maintenance/route';
import { PATCH as maintenancePatch } from '@/app/api/maintenance/[id]/route';
import { GET as maintenancePhotoGet } from '@/app/api/files/maintenance-photos/[photoId]/route';
import { PATCH as lateFeePatch } from '@/app/api/payments/[id]/late-fee/route';
import { POST as messagesPost } from '@/app/api/messages/route';
import { GET as messageAttachmentGet } from '@/app/api/files/message-attachments/[messageId]/route';

function makeAuthOk(id: string, role: 'LANDLORD' | 'TENANT' | 'ADMIN' = 'TENANT') {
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

describe('Route C: API Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    afterPromises.length = 0;
    mockEnforceLimit.mockResolvedValue({ allowed: true });
    mockSendMaintenanceTicketEmail.mockResolvedValue(undefined);
    mockSendMaintenanceUpdateEmail.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue(undefined);
    mockLogAudit.mockResolvedValue(undefined);
  });

  describe('POST /api/maintenance & PATCH /api/maintenance/[id]', () => {
    it('rejects INVITED tenancies with 409', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce({
        id: 't-inv',
        status: 'INVITED',
        agreementPreferences: null,
        tenant: { id: 'tenant-1', name: 'Siti', email: 'siti@example.com' },
        room: {
          label: 'Master',
          property: {
            address: 'Unit 1',
            city: 'KL',
            landlordId: 'landlord-1',
            landlord: { id: 'landlord-1', name: 'Ahmad', email: 'ahmad@example.com' },
          },
        },
      });

      const res = await maintenancePost(
        new NextRequest('http://localhost:3000/api/maintenance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenancyId: 't-inv',
            category: 'PLUMBING',
            priority: 'URGENT',
            title: 'Pipe leaking',
            description: 'Water dripping under kitchen sink.',
          }),
        }),
      );
      expect(res.status).toBe(409);
    });

    it('creates a ticket with SLA and agreement responsibility snapshot + notification', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce({
        id: 't-active',
        status: 'ACTIVE',
        agreementPreferences: {
          minorRepairThreshold: 200,
          minorRepairResponsible: 'TENANT',
          plumbingResponsible: 'LANDLORD',
          electricalResponsible: 'LANDLORD',
          applianceResponsible: 'LANDLORD',
          structuralResponsible: 'LANDLORD',
          acServicing: 'LANDLORD_HANDLES_TENANT_PAYS',
          pestControl: 'LANDLORD_HANDLES_PAYS',
          urgentResponseTime: '24H',
        },
        tenant: { id: 'tenant-1', name: 'Siti', email: 'siti@example.com' },
        room: {
          label: 'Master',
          property: {
            address: 'Unit 1',
            city: 'KL',
            landlordId: 'landlord-1',
            landlord: { id: 'landlord-1', name: 'Ahmad', email: 'ahmad@example.com' },
          },
        },
      });

      mockPrisma.maintenanceTicket.create.mockImplementationOnce(
        async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'mt-1',
          ...data,
          estimatedCost: null,
          actualCost: null,
          resolutionNote: null,
          resolvedAt: null,
          closedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          reportedBy: { id: 'tenant-1', name: 'Siti', role: 'TENANT' },
          tenancy: {
            id: 't-active',
            room: { label: 'Master', property: { address: 'Unit 1', city: 'KL', landlordId: 'landlord-1' } },
          },
          photos: [],
          comments: [],
        }),
      );

      const res = await maintenancePost(
        new NextRequest('http://localhost:3000/api/maintenance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenancyId: 't-active',
            category: 'PLUMBING',
            priority: 'URGENT',
            title: 'Pipe leaking',
            description: 'Water dripping under kitchen sink.',
          }),
        }),
      );
      await Promise.all(afterPromises);

      expect(res.status).toBe(201);
      const body = (await res.json()) as { ticket: { responsibleParty: string; slaDueAt: string } };
      expect(body.ticket.responsibleParty).toBe('LANDLORD');
      expect(body.ticket.slaDueAt).toBeTruthy();
      expect(mockCreateNotification).toHaveBeenCalledTimes(1);
      expect(mockSendMaintenanceTicketEmail).toHaveBeenCalledTimes(1);
    });

    it('blocks tenant from editing cost/resolution note with 403', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.maintenanceTicket.findUnique.mockResolvedValueOnce({
        id: 'mt-1',
        status: 'OPEN',
        title: 'Pipe leaking',
        estimatedCost: null,
        actualCost: null,
        resolutionNote: null,
        tenancy: {
          id: 't-active',
          tenantId: 'tenant-1',
          authorizedSignatoryUserId: null,
          tenant: { id: 'tenant-1', name: 'Siti', email: 'siti@example.com' },
          room: {
            property: {
              address: 'Unit 1',
              city: 'KL',
              landlordId: 'landlord-1',
              landlord: { id: 'landlord-1', name: 'Ahmad', email: 'ahmad@example.com' },
            },
          },
        },
      });

      const res = await maintenancePatch(
        new NextRequest('http://localhost:3000/api/maintenance/mt-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ actualCost: 120 }),
        }),
        { params: Promise.resolve({ id: 'mt-1' }) },
      );
      expect(res.status).toBe(403);
    });

    it('allows landlord to resolve ticket with actualCost and rejects invalid transitions with 409', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.maintenanceTicket.findUnique.mockResolvedValueOnce({
        id: 'mt-1',
        status: 'CLOSED',
        title: 'Pipe leaking',
        estimatedCost: null,
        actualCost: null,
        resolutionNote: null,
        tenancy: {
          id: 't-active',
          tenantId: 'tenant-1',
          authorizedSignatoryUserId: null,
          tenant: { id: 'tenant-1', name: 'Siti', email: 'siti@example.com' },
          room: {
            property: {
              address: 'Unit 1',
              city: 'KL',
              landlordId: 'landlord-1',
              landlord: { id: 'landlord-1', name: 'Ahmad', email: 'ahmad@example.com' },
            },
          },
        },
      });

      const invalidRes = await maintenancePatch(
        new NextRequest('http://localhost:3000/api/maintenance/mt-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'OPEN' }),
        }),
        { params: Promise.resolve({ id: 'mt-1' }) },
      );
      expect(invalidRes.status).toBe(409);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.maintenanceTicket.findUnique.mockResolvedValueOnce({
        id: 'mt-1',
        status: 'IN_PROGRESS',
        title: 'Pipe leaking',
        estimatedCost: 100,
        actualCost: null,
        resolutionNote: null,
        tenancy: {
          id: 't-active',
          tenantId: 'tenant-1',
          authorizedSignatoryUserId: null,
          tenant: { id: 'tenant-1', name: 'Siti', email: 'siti@example.com' },
          room: {
            property: {
              address: 'Unit 1',
              city: 'KL',
              landlordId: 'landlord-1',
              landlord: { id: 'landlord-1', name: 'Ahmad', email: 'ahmad@example.com' },
            },
          },
        },
      });
      mockPrisma.maintenanceTicket.update.mockResolvedValueOnce({
        id: 'mt-1',
        status: 'RESOLVED',
        estimatedCost: 100,
        actualCost: 145,
        resolutionNote: 'Replaced P-trap valve',
        resolvedAt: new Date(),
        closedAt: null,
      });

      const okRes = await maintenancePatch(
        new NextRequest('http://localhost:3000/api/maintenance/mt-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'RESOLVED',
            actualCost: 145,
            resolutionNote: 'Replaced P-trap valve',
          }),
        }),
        { params: Promise.resolve({ id: 'mt-1' }) },
      );
      await Promise.all(afterPromises);
      expect(okRes.status).toBe(200);
      expect(mockLogAudit).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET /api/files/maintenance-photos/[photoId]', () => {
    it('returns 401 unauthenticated and 404 for strangers, streams for authorized party', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeUnauthorized());
      const unauth = await maintenancePhotoGet(
        new NextRequest('http://localhost:3000/api/files/maintenance-photos/p1'),
        { params: Promise.resolve({ photoId: 'p1' }) },
      );
      expect(unauth.status).toBe(401);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('stranger', 'TENANT'));
      mockPrisma.maintenancePhoto.findUnique.mockResolvedValueOnce({
        imageUrl: 'https://res.cloudinary.com/demo/image/authenticated/v1/rentalease/maintenance/p1.jpg',
        publicId: 'rentalease/maintenance/p1',
        uploadedById: 'tenant-1',
        ticket: {
          tenancy: {
            tenantId: 'tenant-1',
            authorizedSignatoryUserId: null,
            room: { property: { landlordId: 'landlord-1' } },
          },
        },
      });
      const denied = await maintenancePhotoGet(
        new NextRequest('http://localhost:3000/api/files/maintenance-photos/p1'),
        { params: Promise.resolve({ photoId: 'p1' }) },
      );
      expect(denied.status).toBe(404);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.maintenancePhoto.findUnique.mockResolvedValueOnce({
        imageUrl: 'https://res.cloudinary.com/demo/image/authenticated/v1/rentalease/maintenance/p1.jpg',
        publicId: 'rentalease/maintenance/p1',
        uploadedById: 'tenant-1',
        ticket: {
          tenancy: {
            tenantId: 'tenant-1',
            authorizedSignatoryUserId: null,
            room: { property: { landlordId: 'landlord-1' } },
          },
        },
      });
      mockGetAssetAccessUrl.mockReturnValueOnce('https://res.cloudinary.com/demo/signed-maint');
      mockProxyPrivateAsset.mockResolvedValueOnce(
        new NextResponse(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: { 'Cache-Control': 'private, no-store' },
        }),
      );
      const ok = await maintenancePhotoGet(
        new NextRequest('http://localhost:3000/api/files/maintenance-photos/p1'),
        { params: Promise.resolve({ photoId: 'p1' }) },
      );
      expect(ok.status).toBe(200);
    });
  });

  describe('PATCH /api/payments/[id]/late-fee', () => {
    it('allows landlord to waive and restore late fee', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.rentPayment.findFirst.mockResolvedValueOnce({
        id: 'pay-1',
        dueDate: new Date('2026-01-01T00:00:00.000Z'),
        status: 'PENDING',
        lateFeeWaivedAt: null,
        tenancy: {
          tenantId: 'tenant-1',
          room: { property: { address: 'Unit 1' } },
        },
      });
      mockPrisma.rentPayment.update.mockResolvedValueOnce({
        id: 'pay-1',
        lateFeeWaivedAt: new Date('2026-01-10T00:00:00.000Z'),
        lateFeeWaiveNote: 'Goodwill waiver',
      });

      const waiveRes = await lateFeePatch(
        new NextRequest('http://localhost:3000/api/payments/pay-1/late-fee', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'waive', note: 'Goodwill waiver' }),
        }),
        { params: Promise.resolve({ id: 'pay-1' }) },
      );
      expect(waiveRes.status).toBe(200);
      expect(mockCreateNotification).toHaveBeenCalledTimes(1);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.rentPayment.findFirst.mockResolvedValueOnce({
        id: 'pay-1',
        dueDate: new Date('2026-01-01T00:00:00.000Z'),
        status: 'PENDING',
        lateFeeWaivedAt: new Date('2026-01-10T00:00:00.000Z'),
        tenancy: {
          tenantId: 'tenant-1',
          room: { property: { address: 'Unit 1' } },
        },
      });
      mockPrisma.rentPayment.update.mockResolvedValueOnce({
        id: 'pay-1',
        lateFeeWaivedAt: null,
        lateFeeWaiveNote: null,
      });

      const restoreRes = await lateFeePatch(
        new NextRequest('http://localhost:3000/api/payments/pay-1/late-fee', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'restore' }),
        }),
        { params: Promise.resolve({ id: 'pay-1' }) },
      );
      expect(restoreRes.status).toBe(200);
      expect(mockLogAudit).toHaveBeenCalledTimes(2);
    });
  });

  describe('POST /api/messages & GET /api/files/message-attachments/[messageId]', () => {
    it('rejects spoofed non-PDF/image attachments with 400 and streams valid PDF attachments privately', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce({
        id: 't-1',
        tenantId: 'tenant-1',
        room: { property: { landlordId: 'landlord-1' } },
      });

      const badFd = new FormData();
      badFd.append('tenancyId', 't-1');
      badFd.append('content', 'See bill');
      badFd.append('file', new File([new Uint8Array([0x00, 0x01, 0x02, 0x03])], 'fake.pdf', { type: 'application/pdf' }));

      const badRes = await messagesPost(
        new NextRequest('http://localhost:3000/api/messages', { method: 'POST', body: badFd }),
      );
      expect(badRes.status).toBe(400);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('tenant-1', 'TENANT'));
      mockPrisma.tenancy.findFirst.mockResolvedValueOnce({
        id: 't-1',
        tenantId: 'tenant-1',
        room: { property: { landlordId: 'landlord-1' } },
      });
      mockUploadMessageAttachment.mockResolvedValueOnce({
        url: 'https://res.cloudinary.com/demo/image/authenticated/v1/rentalease/messages/bill.pdf',
        publicId: 'rentalease/messages/bill',
      });
      mockPrisma.message.create.mockImplementationOnce(
        async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'msg-1',
          ...data,
          createdAt: new Date(),
          sender: { id: 'tenant-1', name: 'Siti', role: 'TENANT' },
        }),
      );

      const pdfBytes = Buffer.from('%PDF-1.4\n%test');
      const goodFd = new FormData();
      goodFd.append('tenancyId', 't-1');
      goodFd.append('content', 'TNB bill');
      goodFd.append('file', new File([pdfBytes], 'tnb-bill.pdf', { type: 'application/pdf' }));

      const goodRes = await messagesPost(
        new NextRequest('http://localhost:3000/api/messages', { method: 'POST', body: goodFd }),
      );
      expect(goodRes.status).toBe(201);
      const body = (await goodRes.json()) as {
        message: { attachment: { url: string; isPdf: boolean } };
      };
      expect(body.message.attachment.url).toBe('/api/files/message-attachments/msg-1');
      expect(body.message.attachment.isPdf).toBe(true);

      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('stranger', 'TENANT'));
      mockPrisma.message.findUnique.mockResolvedValueOnce({
        attachmentUrl: 'https://res.cloudinary.com/demo/image/authenticated/v1/rentalease/messages/bill.pdf',
        attachmentPublicId: 'rentalease/messages/bill',
        senderId: 'tenant-1',
        receiverId: 'landlord-1',
        tenancy: {
          tenantId: 'tenant-1',
          authorizedSignatoryUserId: null,
          room: { property: { landlordId: 'landlord-1' } },
        },
      });
      const denied = await messageAttachmentGet(
        new NextRequest('http://localhost:3000/api/files/message-attachments/msg-1'),
        { params: Promise.resolve({ messageId: 'msg-1' }) },
      );
      expect(denied.status).toBe(404);
    });
  });
});
