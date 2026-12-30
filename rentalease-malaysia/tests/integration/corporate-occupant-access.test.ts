import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireActiveSession,
  mockEnforceLimit,
  mockRenderToBuffer,
  mockPrisma,
} = vi.hoisted(() => ({
  mockRequireActiveSession: vi.fn(),
  mockEnforceLimit: vi.fn(),
  mockRenderToBuffer: vi.fn(),
  mockPrisma: {
    tenancy: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    agreement: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    blockchainAnchor: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    conditionReport: {
      findMany: vi.fn(),
    },
    corporateOccupant: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/lib/authz', () => ({ requireActiveSession: mockRequireActiveSession }));
vi.mock('@/lib/ratelimit', () => ({
  enforceLimit: mockEnforceLimit,
  pdfDownloadRateLimit: { kind: 'pdf' },
  anchorRetryRateLimit: { kind: 'anchorRetry' },
  uploadRateLimit: { kind: 'upload' },
}));
vi.mock('@/lib/blockchain', () => ({ isSepoliaConfigured: () => false }));
vi.mock('@/lib/blockchainAnchors', () => ({
  createAndBroadcastAnchor: vi.fn(),
  defaultAnchorLabel: (recordType: string) => recordType,
  formatAnchorReferenceCode: (id: string) => `REF-${id}`,
  recomputeAnchorIntegrity: vi.fn(),
  retryOrSyncAnchor: vi.fn(),
  syncAnchorReceipt: vi.fn(),
}));
vi.mock('@/lib/cloudinary', () => ({
  uploadProofDocument: vi.fn(),
  deletePaymentProof: vi.fn(),
}));
vi.mock('@/lib/notifications', () => ({ createNotification: vi.fn() }));
vi.mock('@/lib/messages', () => ({ sendSystemMessage: vi.fn() }));
vi.mock('@react-pdf/renderer', () => ({
  renderToBuffer: mockRenderToBuffer,
}));
vi.mock('@/lib/pdf/AgreementPDF', () => ({
  AgreementPDF: () => null,
}));

import { GET as getTenancy } from '@/app/api/tenancies/[id]/route';
import {
  GET as getAnchors,
  POST as postAnchor,
} from '@/app/api/tenancies/[id]/anchors/route';
import {
  GET as getConditionReports,
  POST as postConditionReport,
} from '@/app/api/condition-reports/route';
import { GET as getAgreementPdf } from '@/app/api/agreements/[id]/pdf/route';
import { PATCH as patchAgreementRespond } from '@/app/api/agreements/[id]/respond/route';
import { POST as postDepositProof } from '@/app/api/tenancies/[id]/deposit-proof/route';
import {
  GET as getCorporateOccupants,
  POST as postCorporateOccupant,
} from '@/app/api/tenancies/[id]/corporate-occupants/route';

const OCCUPANT_USER_ID = 'user-linked-occ';
const REMOVED_USER_ID = 'user-removed-occ';
const SIGNATORY_USER_ID = 'user-signatory';
const LANDLORD_USER_ID = 'user-landlord';
const TENANCY_ID = 'ten-corp-1';
const AGREEMENT_ID = 'agr-corp-1';

function makeAuthOk(userId: string, role: 'TENANT' | 'LANDLORD' = 'TENANT') {
  return {
    ok: true as const,
    session: {
      user: {
        id: userId,
        role,
        name: 'Corporate Occupant',
        email: `${userId}@example.local`,
      },
    },
  };
}

function whereMatchesLinkedOccupant(where: unknown, userId: string): boolean {
  const json = JSON.stringify(where);
  return (
    json.includes(`"linkedUserId":"${userId}"`) &&
    json.includes('"status":"LINKED"') &&
    json.includes('"leasePartyType":"CORPORATE"')
  );
}

describe('corporate occupant read-only access enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireActiveSession.mockResolvedValue(makeAuthOk(OCCUPANT_USER_ID, 'TENANT'));
    mockEnforceLimit.mockResolvedValue({ allowed: true });
    mockRenderToBuffer.mockResolvedValue(Buffer.from('%PDF-1.4 mock'));
  });

  it('grants GET /api/tenancies/[id] to LINKED corporate occupant and denies REMOVED occupant', async () => {
    mockPrisma.tenancy.findFirst.mockImplementation(async ({ where }: { where: unknown }) => {
      if (whereMatchesLinkedOccupant(where, OCCUPANT_USER_ID)) {
        return { id: TENANCY_ID, leasePartyType: 'CORPORATE', status: 'ACTIVE' };
      }
      return null;
    });

    const okRes = await getTenancy(
      new NextRequest(`http://localhost/api/tenancies/${TENANCY_ID}`),
      { params: Promise.resolve({ id: TENANCY_ID }) },
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toMatchObject({ id: TENANCY_ID });

    mockRequireActiveSession.mockResolvedValue(makeAuthOk(REMOVED_USER_ID, 'TENANT'));
    const deniedRes = await getTenancy(
      new NextRequest(`http://localhost/api/tenancies/${TENANCY_ID}`),
      { params: Promise.resolve({ id: TENANCY_ID }) },
    );
    expect(deniedRes.status).toBe(404);
  });

  it('allows GET anchors for LINKED occupant and blocks POST anchor retries', async () => {
    mockPrisma.tenancy.findFirst.mockImplementation(async ({ where }: { where: unknown }) => {
      if (whereMatchesLinkedOccupant(where, OCCUPANT_USER_ID)) {
        return {
          id: TENANCY_ID,
          agreement: null,
          blockchainAnchors: [],
        };
      }
      return null;
    });

    const getRes = await getAnchors(
      new NextRequest(`http://localhost/api/tenancies/${TENANCY_ID}/anchors`),
      { params: Promise.resolve({ id: TENANCY_ID }) },
    );
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toMatchObject({ tenancyId: TENANCY_ID, anchors: [] });

    const postRes = await postAnchor(
      new NextRequest(`http://localhost/api/tenancies/${TENANCY_ID}/anchors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retry', anchorId: 'anc-1' }),
      }),
      { params: Promise.resolve({ id: TENANCY_ID }) },
    );
    expect(postRes.status).toBe(404);
  });

  it('allows GET condition reports for LINKED occupant and blocks POST creation', async () => {
    mockPrisma.tenancy.findUnique.mockResolvedValue({
      id: TENANCY_ID,
      tenantId: SIGNATORY_USER_ID,
      authorizedSignatoryUserId: SIGNATORY_USER_ID,
      leasePartyType: 'CORPORATE',
      room: { property: { landlordId: LANDLORD_USER_ID, landlord: { id: LANDLORD_USER_ID, name: 'Landlord' } } },
      tenant: { id: SIGNATORY_USER_ID, name: 'Signatory' },
      corporateOccupants: [{ id: 'occ-1' }],
    });
    mockPrisma.conditionReport.findMany.mockResolvedValue([
      {
        id: 'rep-1',
        status: 'SUBMITTED',
        photos: [{ id: 'photo-1', imageUrl: 'https://res.cloudinary.com/demo/photo-1.jpg' }],
        checklistItems: [],
      },
    ]);

    const getRes = await getConditionReports(
      new NextRequest(`http://localhost/api/condition-reports?tenancyId=${TENANCY_ID}`),
    );
    expect(getRes.status).toBe(200);
    const reports = await getRes.json();
    expect(reports[0].photos[0].imageUrl).toBe('/api/files/condition-photos/photo-1');

    const postRes = await postConditionReport(
      new NextRequest('http://localhost/api/condition-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenancyId: TENANCY_ID, type: 'INSPECTION' }),
      }),
    );
    expect(postRes.status).toBe(403);
  });

  it('allows SIGNED agreement PDF for LINKED occupant and blocks DRAFT PDF', async () => {
    const baseAgreement = {
      id: AGREEMENT_ID,
      rawContent: 'RESIDENTIAL TENANCY AGREEMENT',
      contentHash: 'abc123',
      signedAt: new Date('2026-01-01T00:00:00.000Z'),
      signedByIp: '127.0.0.1',
      txHash: null,
      tenancy: {
        leasePartyType: 'CORPORATE',
        companyName: 'Acme Sdn Bhd',
        companyRegistrationNo: '202601000001',
        authorizedSignatoryName: 'Alice Signatory',
        authorizedSignatoryRole: 'Director',
        tenant: { name: 'Alice Signatory' },
        room: {
          label: 'Master Room',
          property: {
            address: '1 Jalan Ampang',
            city: 'Kuala Lumpur',
            state: 'WP Kuala Lumpur',
            landlordId: LANDLORD_USER_ID,
          },
        },
      },
    };

    mockPrisma.agreement.findFirst.mockResolvedValue({ ...baseAgreement, status: 'SIGNED' });
    const signedRes = await getAgreementPdf(
      new NextRequest(`http://localhost/api/agreements/${AGREEMENT_ID}/pdf`),
      { params: Promise.resolve({ id: AGREEMENT_ID }) },
    );
    expect(signedRes.status).toBe(200);
    expect(signedRes.headers.get('Content-Type')).toBe('application/pdf');

    mockPrisma.agreement.findFirst.mockResolvedValue({ ...baseAgreement, status: 'DRAFT' });
    const draftRes = await getAgreementPdf(
      new NextRequest(`http://localhost/api/agreements/${AGREEMENT_ID}/pdf`),
      { params: Promise.resolve({ id: AGREEMENT_ID }) },
    );
    expect(draftRes.status).toBe(403);
  });

  it('masks sibling ICs on GET corporate-occupants while keeping own IC intact, and blocks POST', async () => {
    mockPrisma.tenancy.findFirst.mockImplementation(async ({ where }: { where: unknown }) => {
      if (whereMatchesLinkedOccupant(where, OCCUPANT_USER_ID)) {
        return {
          id: TENANCY_ID,
          status: 'ACTIVE',
          authorizedSignatoryUserId: SIGNATORY_USER_ID,
        };
      }
      return null;
    });

    mockPrisma.corporateOccupant.findMany.mockResolvedValue([
      {
        id: 'occ-self',
        name: 'Linked Occupant',
        icNumber: '900101-14-1234',
        linkedUserId: OCCUPANT_USER_ID,
        status: 'LINKED',
      },
      {
        id: 'occ-other',
        name: 'Other Occupant',
        icNumber: '920202-10-5678',
        linkedUserId: 'user-other',
        status: 'LINKED',
      },
    ]);

    const getRes = await getCorporateOccupants(
      new NextRequest(`http://localhost/api/tenancies/${TENANCY_ID}/corporate-occupants`),
      { params: Promise.resolve({ id: TENANCY_ID }) },
    );
    expect(getRes.status).toBe(200);
    const list = await getRes.json();
    expect(list[0].icNumber).toBe('900101-14-1234');
    expect(list[1].icNumber).toBe('******-**-5678');

    const postRes = await postCorporateOccupant(
      new NextRequest(`http://localhost/api/tenancies/${TENANCY_ID}/corporate-occupants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Unauthorized Add' }),
      }),
      { params: Promise.resolve({ id: TENANCY_ID }) },
    );
    expect(postRes.status).toBe(404);
  });

  it('blocks agreement respond PATCH and deposit-proof POST for LINKED corporate occupant', async () => {
    mockPrisma.agreement.findUnique.mockResolvedValue({
      id: AGREEMENT_ID,
      status: 'FINALIZED',
      tenancy: {
        tenantId: SIGNATORY_USER_ID,
        authorizedSignatoryUserId: SIGNATORY_USER_ID,
        leasePartyType: 'CORPORATE',
        tenant: { id: SIGNATORY_USER_ID, name: 'Signatory' },
        authorizedSignatoryUser: { id: SIGNATORY_USER_ID, name: 'Signatory' },
        room: { property: { landlordId: LANDLORD_USER_ID, address: '1 Jalan Ampang' } },
        agreementPreferences: { rentDueDay: 1 },
      },
    });

    const respondRes = await patchAgreementRespond(
      new NextRequest(`http://localhost/api/agreements/${AGREEMENT_ID}/respond`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'SIGN', signedAcknowledged: true }),
      }),
      { params: Promise.resolve({ id: AGREEMENT_ID }) },
    );
    expect(respondRes.status).toBe(403);

    mockPrisma.tenancy.findUnique.mockResolvedValue({
      id: TENANCY_ID,
      tenantId: SIGNATORY_USER_ID,
      status: 'PENDING',
      depositAmount: 2000,
      depositStatus: 'UNPAID',
      room: { property: { landlordId: LANDLORD_USER_ID, address: '1 Jalan Ampang' } },
      tenant: { id: SIGNATORY_USER_ID, name: 'Signatory' },
    });

    const depositRes = await postDepositProof(
      new NextRequest(`http://localhost/api/tenancies/${TENANCY_ID}/deposit-proof`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: TENANCY_ID }) },
    );
    expect(depositRes.status).toBe(404);
  });
});
