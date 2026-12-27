import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetServerSession,
  mockRequireActiveSession,
  mockEnforceLimit,
  mockSendEmailVerificationEmail,
  mockSendWelcomeEmail,
  mockGetAssetAccessUrl,
  mockProxyPrivateAsset,
  mockPrisma,
  afterPromises,
} = vi.hoisted(() => {
  const pending: Promise<unknown>[] = [];
  return {
    afterPromises: pending,
    mockGetServerSession: vi.fn(),
    mockRequireActiveSession: vi.fn(),
    mockEnforceLimit: vi.fn(),
    mockSendEmailVerificationEmail: vi.fn(),
    mockSendWelcomeEmail: vi.fn(),
    mockGetAssetAccessUrl: vi.fn(),
    mockProxyPrivateAsset: vi.fn(),
    mockPrisma: {
      user: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
      },
      emailVerificationToken: {
        findUnique: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
        deleteMany: vi.fn(),
      },
      conditionPhoto: {
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(),
    },
  };
});

vi.mock('next-auth', () => ({ getServerSession: mockGetServerSession }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/lib/authz', () => ({ requireActiveSession: mockRequireActiveSession }));
vi.mock('@/lib/ratelimit', () => ({
  enforceLimit: mockEnforceLimit,
  registerRateLimit: { kind: 'register' },
  emailVerificationIpRateLimit: { kind: 'verifyIp' },
  emailVerificationResendRateLimit: { kind: 'verifyResend' },
}));
vi.mock('@/lib/email', () => ({
  sendEmailVerificationEmail: mockSendEmailVerificationEmail,
  sendWelcomeEmail: mockSendWelcomeEmail,
}));
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(),
  getIp: () => '127.0.0.1',
}));
vi.mock('@/lib/cloudinary', () => ({
  getAssetAccessUrl: mockGetAssetAccessUrl,
}));
vi.mock('@/lib/privateFileResponse', () => ({
  proxyPrivateAsset: mockProxyPrivateAsset,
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

import { POST as registerPost } from '@/app/api/register/route';
import { POST as verifyEmailPost } from '@/app/api/verify-email/route';
import { POST as resendEmailPost } from '@/app/api/verify-email/resend/route';
import { GET as conditionPhotoGet } from '@/app/api/files/condition-photos/[photoId]/route';
import { hashVerificationToken } from '@/lib/resetToken';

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

function buildRegisterForm(overrides: Record<string, string> = {}): FormData {
  const defaults: Record<string, string> = {
    name: 'Aisyah binti Ali',
    email: 'aisyah@example.com',
    password: 'StrongPassword123!',
    role: 'TENANT',
    phone: '012-3456789',
    icNumber: '950101-14-5678',
    acceptedTerms: 'true',
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...defaults, ...overrides })) {
    fd.append(k, v);
  }
  return fd;
}

describe('Route B: API Integration Tests', () => {
  const originalNextAuthUrl = process.env.NEXTAUTH_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    afterPromises.length = 0;
    process.env.NEXTAUTH_URL = 'https://rentalease.test';
    mockEnforceLimit.mockResolvedValue({ allowed: true });
    mockGetServerSession.mockResolvedValue(null);
    mockSendEmailVerificationEmail.mockResolvedValue(undefined);
    mockSendWelcomeEmail.mockResolvedValue(undefined);
    mockPrisma.$transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: typeof mockPrisma) => Promise<unknown>)(mockPrisma);
      }
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return undefined;
    });
  });

  afterEach(() => {
    process.env.NEXTAUTH_URL = originalNextAuthUrl;
  });

  describe('POST /api/register', () => {
    it('rejects registration when acceptedTerms is missing or false', async () => {
      const res = await registerPost(
        new NextRequest('http://localhost:3000/api/register', {
          method: 'POST',
          body: buildRegisterForm({ acceptedTerms: 'false' }),
        }),
      );
      expect(res.status).toBe(400);
      const data = (await res.json()) as { error?: string };
      expect(data.error).toContain('Terms of Service and Privacy Policy');
    });

    it('returns the exact same unified 409 message for duplicate email and duplicate IC', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'existing-1' });
      const resEmail = await registerPost(
        new NextRequest('http://localhost:3000/api/register', {
          method: 'POST',
          body: buildRegisterForm({ email: 'dup@example.com' }),
        }),
      );
      expect(resEmail.status).toBe(409);
      const bodyEmail = (await resEmail.json()) as { error: string };

      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'existing-2' });
      const resIc = await registerPost(
        new NextRequest('http://localhost:3000/api/register', {
          method: 'POST',
          body: buildRegisterForm({ email: 'new@example.com', icNumber: '900101-14-1234' }),
        }),
      );
      expect(resIc.status).toBe(409);
      const bodyIc = (await resIc.json()) as { error: string };

      expect(bodyEmail.error).toBe(bodyIc.error);
      expect(bodyEmail.error.toLowerCase()).not.toContain('ic already');
      expect(bodyEmail.error.toLowerCase()).not.toContain('email already');
    });

    it('persists consent timestamps, stores hashed verification token, and sends verification email', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      mockPrisma.user.create.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'user-new-1',
        name: data.name,
        email: data.email,
        role: data.role,
        createdAt: new Date(),
      }));
      mockPrisma.emailVerificationToken.create.mockResolvedValueOnce({ id: 'evt-1' });

      const res = await registerPost(
        new NextRequest('http://localhost:3000/api/register', {
          method: 'POST',
          body: buildRegisterForm(),
        }),
      );
      await Promise.all(afterPromises);

      expect(res.status).toBe(201);
      const createCall = mockPrisma.user.create.mock.calls[0][0] as {
        data: { termsAcceptedAt: Date; privacyAcceptedAt: Date; email: string };
      };
      expect(createCall.data.termsAcceptedAt).toBeInstanceOf(Date);
      expect(createCall.data.privacyAcceptedAt).toBeInstanceOf(Date);
      expect(createCall.data.email).toBe('aisyah@example.com');

      expect(mockSendEmailVerificationEmail).toHaveBeenCalledTimes(1);
      const [, , verifyUrl] = mockSendEmailVerificationEmail.mock.calls[0] as [
        string,
        string,
        string,
        string,
      ];
      const parsedToken = new URL(verifyUrl).searchParams.get('token');
      expect(parsedToken).toMatch(/^[a-f0-9]{64}$/);

      const tokenCreate = mockPrisma.emailVerificationToken.create.mock.calls[0][0] as {
        data: { token: string };
      };
      expect(tokenCreate.data.token).toBe(hashVerificationToken(parsedToken!));
      expect(tokenCreate.data.token).not.toBe(parsedToken);
    });
  });

  describe('POST /api/verify-email', () => {
    it('marks a valid token used and sets emailVerifiedAt', async () => {
      const rawToken = 'f'.repeat(64);
      mockPrisma.emailVerificationToken.findUnique.mockResolvedValueOnce({
        id: 'evt-1',
        userId: 'user-1',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { deletedAt: null, isSuspended: false, emailVerifiedAt: null },
      });
      mockPrisma.emailVerificationToken.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.user.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.emailVerificationToken.deleteMany.mockResolvedValueOnce({ count: 0 });

      const res = await verifyEmailPost(
        new NextRequest('http://localhost:3000/api/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: rawToken }),
        }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true });
      expect(mockPrisma.emailVerificationToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { token: hashVerificationToken(rawToken) },
        }),
      );
    });

    it('rejects expired or already-used tokens with 400', async () => {
      mockPrisma.emailVerificationToken.findUnique.mockResolvedValueOnce({
        id: 'evt-expired',
        userId: 'user-1',
        usedAt: null,
        expiresAt: new Date(Date.now() - 10_000),
        user: { deletedAt: null, isSuspended: false, emailVerifiedAt: null },
      });

      const res = await verifyEmailPost(
        new NextRequest('http://localhost:3000/api/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: 'a'.repeat(64) }),
        }),
      );
      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/verify-email/resend', () => {
    it('returns generic 200 without sending email for unknown accounts', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);

      const res = await resendEmailPost(
        new NextRequest('http://localhost:3000/api/verify-email/resend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody@example.com' }),
        }),
      );
      await Promise.all(afterPromises);

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true });
      expect(mockSendEmailVerificationEmail).not.toHaveBeenCalled();
    });

    it('replaces open tokens and sends a new verification link for unverified users', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-2',
        name: 'Bala',
        email: 'bala@example.com',
        role: 'LANDLORD',
        deletedAt: null,
        isSuspended: false,
        emailVerifiedAt: null,
      });
      mockPrisma.emailVerificationToken.deleteMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.emailVerificationToken.create.mockResolvedValueOnce({ id: 'evt-2' });

      const res = await resendEmailPost(
        new NextRequest('http://localhost:3000/api/verify-email/resend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'BALA@example.com' }),
        }),
      );
      await Promise.all(afterPromises);

      expect(res.status).toBe(200);
      expect(mockPrisma.emailVerificationToken.deleteMany).toHaveBeenCalled();
      expect(mockPrisma.emailVerificationToken.create).toHaveBeenCalled();
      expect(mockSendEmailVerificationEmail).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET /api/files/condition-photos/[photoId]', () => {
    it('returns 401 when unauthenticated', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeUnauthorized());
      const res = await conditionPhotoGet(
        new NextRequest('http://localhost:3000/api/files/condition-photos/p1'),
        { params: Promise.resolve({ photoId: 'p1' }) },
      );
      expect(res.status).toBe(401);
    });

    it('hides DRAFT report photos from the other tenancy party', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.conditionPhoto.findUnique.mockResolvedValueOnce({
        imageUrl: 'https://res.cloudinary.com/demo/image/authenticated/v1/rentalease/conditions/p1.jpg',
        publicId: 'rentalease/conditions/p1',
        uploadedById: 'tenant-1',
        report: {
          status: 'DRAFT',
          createdById: 'tenant-1',
          tenancy: {
            tenantId: 'tenant-1',
            authorizedSignatoryUserId: null,
            room: { property: { landlordId: 'landlord-1' } },
          },
        },
      });

      const res = await conditionPhotoGet(
        new NextRequest('http://localhost:3000/api/files/condition-photos/p1'),
        { params: Promise.resolve({ photoId: 'p1' }) },
      );
      expect(res.status).toBe(404);
      expect(mockProxyPrivateAsset).not.toHaveBeenCalled();
    });

    it('returns 404 for unrelated users', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('stranger-99', 'TENANT'));
      mockPrisma.conditionPhoto.findUnique.mockResolvedValueOnce({
        imageUrl: 'https://res.cloudinary.com/demo/image/authenticated/v1/rentalease/conditions/p1.jpg',
        publicId: 'rentalease/conditions/p1',
        uploadedById: 'tenant-1',
        report: {
          status: 'PENDING_REVIEW',
          createdById: 'tenant-1',
          tenancy: {
            tenantId: 'tenant-1',
            authorizedSignatoryUserId: null,
            room: { property: { landlordId: 'landlord-1' } },
          },
        },
      });

      const res = await conditionPhotoGet(
        new NextRequest('http://localhost:3000/api/files/condition-photos/p1'),
        { params: Promise.resolve({ photoId: 'p1' }) },
      );
      expect(res.status).toBe(404);
    });

    it('streams private condition photo for authorized landlord once submitted', async () => {
      mockRequireActiveSession.mockResolvedValueOnce(makeAuthOk('landlord-1', 'LANDLORD'));
      mockPrisma.conditionPhoto.findUnique.mockResolvedValueOnce({
        imageUrl: 'https://res.cloudinary.com/demo/image/authenticated/v1/rentalease/conditions/p1.jpg',
        publicId: 'rentalease/conditions/p1',
        uploadedById: 'tenant-1',
        report: {
          status: 'PENDING_REVIEW',
          createdById: 'tenant-1',
          tenancy: {
            tenantId: 'tenant-1',
            authorizedSignatoryUserId: null,
            room: { property: { landlordId: 'landlord-1' } },
          },
        },
      });
      mockGetAssetAccessUrl.mockReturnValueOnce('https://res.cloudinary.com/demo/signed');
      mockProxyPrivateAsset.mockResolvedValueOnce(
        new NextResponse(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: {
            'Content-Type': 'image/jpeg',
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        }),
      );

      const res = await conditionPhotoGet(
        new NextRequest('http://localhost:3000/api/files/condition-photos/p1'),
        { params: Promise.resolve({ photoId: 'p1' }) },
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(mockProxyPrivateAsset).toHaveBeenCalledWith('https://res.cloudinary.com/demo/signed');
    });
  });
});
