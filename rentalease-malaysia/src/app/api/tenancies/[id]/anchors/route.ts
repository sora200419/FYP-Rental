// GET  /api/tenancies/[id]/anchors — Lists multi-milestone on-chain proofs for a tenancy.
// POST /api/tenancies/[id]/anchors — Verifies or retries a milestone anchor.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { isSepoliaConfigured } from '@/lib/blockchain';
import {
  createAndBroadcastAnchor,
  defaultAnchorLabel,
  formatAnchorReferenceCode,
  recomputeAnchorIntegrity,
  retryOrSyncAnchor,
  syncAnchorReceipt,
} from '@/lib/blockchainAnchors';
import { anchorRetryRateLimit, enforceLimit } from '@/lib/ratelimit';
import { linkedCorporateOccupantWhere } from '@/lib/corporate-tenancy-access';

export const dynamic = 'force-dynamic';

function tenancyAccessWhere(
  id: string,
  userId: string,
  isAdmin: boolean,
  allowCorporateOccupant = false,
) {
  return {
    id,
    ...(isAdmin
      ? {}
      : {
          OR: [
            { room: { property: { landlordId: userId } } },
            { tenantId: userId },
            { authorizedSignatoryUserId: userId },
            ...(allowCorporateOccupant ? [linkedCorporateOccupantWhere(userId)] : []),
          ],
        }),
  };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const isAdmin = session.user.role === 'ADMIN';

  const tenancy = await prisma.tenancy.findFirst({
    where: tenancyAccessWhere(id, session.user.id, isAdmin, true),
    select: {
      id: true,
      agreement: {
        select: {
          id: true,
          contentHash: true,
          txHash: true,
          signedAt: true,
          createdAt: true,
        },
      },
      blockchainAnchors: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          recordType: true,
          entityId: true,
          label: true,
          payloadHash: true,
          txHash: true,
          network: true,
          status: true,
          blockNumber: true,
          blockTimestamp: true,
          signerAddress: true,
          attempts: true,
          lastAttemptAt: true,
          lastError: true,
          createdAt: true,
        },
      },
    },
  });

  if (!tenancy) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  const anchors = tenancy.blockchainAnchors.map((a) => ({
    id: a.id,
    referenceCode: formatAnchorReferenceCode(a.id),
    recordType: a.recordType,
    entityId: a.entityId,
    label: a.label,
    payloadHash: a.payloadHash,
    txHash: a.txHash,
    network: a.network,
    status: a.status as 'PENDING' | 'BROADCAST' | 'CONFIRMED' | 'FAILED' | 'LEGACY',
    blockNumber: a.blockNumber,
    blockTimestamp: a.blockTimestamp?.toISOString() ?? null,
    signerAddress: a.signerAddress,
    attempts: a.attempts,
    lastAttemptAt: a.lastAttemptAt?.toISOString() ?? null,
    lastError: a.lastError,
    createdAt: a.createdAt.toISOString(),
    isLegacyFallback: false,
  }));

  const hasAgreementAnchor = anchors.some((a) => a.recordType === 'AGREEMENT_TEXT');
  if (!hasAgreementAnchor && tenancy.agreement?.contentHash) {
    anchors.unshift({
      id: `legacy-${tenancy.agreement.id}`,
      referenceCode: formatAnchorReferenceCode(tenancy.agreement.id),
      recordType: 'AGREEMENT_TEXT',
      entityId: tenancy.agreement.id,
      label: defaultAnchorLabel('AGREEMENT_TEXT'),
      payloadHash: tenancy.agreement.contentHash.toLowerCase(),
      txHash: tenancy.agreement.txHash,
      network: 'sepolia',
      status: tenancy.agreement.txHash ? 'LEGACY' : 'PENDING',
      blockNumber: null,
      blockTimestamp: null,
      signerAddress: null,
      attempts: 0,
      lastAttemptAt: null,
      lastError: null,
      createdAt: (tenancy.agreement.signedAt ?? tenancy.agreement.createdAt).toISOString(),
      isLegacyFallback: true,
    });
  }

  return NextResponse.json(
    {
      tenancyId: tenancy.id,
      sepoliaConfigured: isSepoliaConfigured(),
      anchors,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    anchorRetryRateLimit,
    session.user.id,
    'Too many verification or retry requests. Please wait a few minutes.',
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: rate.message },
      { status: 429, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  let body: { action?: unknown; anchorId?: unknown; backfillAgreement?: unknown };
  try {
    body = (await request.json()) as {
      action?: unknown;
      anchorId?: unknown;
      backfillAgreement?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const action = body.action;
  if (action !== 'retry' && action !== 'verify') {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  }

  const { id } = await params;
  const isAdmin = session.user.role === 'ADMIN';

  const tenancy = await prisma.tenancy.findFirst({
    where: tenancyAccessWhere(id, session.user.id, isAdmin),
    select: {
      id: true,
      agreement: {
        select: {
          id: true,
          contentHash: true,
          txHash: true,
        },
      },
    },
  });

  if (!tenancy) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  if (action === 'retry' && body.backfillAgreement === true) {
    if (!tenancy.agreement?.contentHash) {
      return NextResponse.json(
        { error: 'Signed agreement hash not found for this tenancy.' },
        { status: 409 },
      );
    }

    const updated = await createAndBroadcastAnchor({
      tenancyId: tenancy.id,
      recordType: 'AGREEMENT_TEXT',
      entityId: tenancy.agreement.id,
      label: defaultAnchorLabel('AGREEMENT_TEXT'),
      payloadHash: tenancy.agreement.contentHash,
    });

    return NextResponse.json(
      {
        ok: Boolean(updated.txHash),
        anchor: {
          id: updated.id,
          referenceCode: formatAnchorReferenceCode(updated.id),
          recordType: updated.recordType,
          entityId: updated.entityId,
          label: updated.label,
          payloadHash: updated.payloadHash,
          txHash: updated.txHash,
          network: updated.network,
          status: updated.status,
          blockNumber: updated.blockNumber,
          blockTimestamp: updated.blockTimestamp?.toISOString() ?? null,
          signerAddress: updated.signerAddress,
          attempts: updated.attempts,
          lastAttemptAt: updated.lastAttemptAt?.toISOString() ?? null,
          lastError: updated.lastError,
          createdAt: updated.createdAt.toISOString(),
          isLegacyFallback: false,
        },
        message: updated.txHash
          ? 'Anchor transaction broadcast to Ethereum Sepolia.'
          : updated.lastError ?? 'Anchor queued as pending.',
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  const anchorId = typeof body.anchorId === 'string' ? body.anchorId.trim() : '';
  if (!anchorId) {
    return NextResponse.json({ error: 'anchorId is required' }, { status: 400 });
  }

  const anchor = await prisma.blockchainAnchor.findFirst({
    where: { id: anchorId, tenancyId: tenancy.id },
  });

  if (!anchor) {
    return NextResponse.json({ error: 'Anchor record not found' }, { status: 404 });
  }

  if (action === 'verify') {
    const [integrity, chain] = await Promise.all([
      recomputeAnchorIntegrity(anchor),
      syncAnchorReceipt(anchor),
    ]);
    const refreshed = await prisma.blockchainAnchor.findUnique({
      where: { id: anchor.id },
    });
    const out = refreshed ?? anchor;

    return NextResponse.json(
      {
        anchor: {
          id: out.id,
          referenceCode: formatAnchorReferenceCode(out.id),
          recordType: out.recordType,
          entityId: out.entityId,
          label: out.label,
          payloadHash: out.payloadHash,
          txHash: out.txHash,
          network: out.network,
          status: out.status,
          blockNumber: out.blockNumber,
          blockTimestamp: out.blockTimestamp?.toISOString() ?? null,
          signerAddress: out.signerAddress,
          attempts: out.attempts,
          lastAttemptAt: out.lastAttemptAt?.toISOString() ?? null,
          lastError: out.lastError,
          createdAt: out.createdAt.toISOString(),
          isLegacyFallback: false,
        },
        dbIntegrityValid: integrity.dbIntegrityValid,
        recomputedHash: integrity.recomputedHash,
        chain,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  const retried = await retryOrSyncAnchor(anchor.id);
  const out = retried.anchor ?? anchor;

  return NextResponse.json(
    {
      ok: Boolean(out.txHash),
      anchor: {
        id: out.id,
        referenceCode: formatAnchorReferenceCode(out.id),
        recordType: out.recordType,
        entityId: out.entityId,
        label: out.label,
        payloadHash: out.payloadHash,
        txHash: out.txHash,
        network: out.network,
        status: out.status,
        blockNumber: out.blockNumber,
        blockTimestamp: out.blockTimestamp?.toISOString() ?? null,
        signerAddress: out.signerAddress,
        attempts: out.attempts,
        lastAttemptAt: out.lastAttemptAt?.toISOString() ?? null,
        lastError: out.lastError,
        createdAt: out.createdAt.toISOString(),
        isLegacyFallback: false,
      },
      chain: retried.chain,
      message: out.txHash
        ? 'Anchor transaction synced with Ethereum Sepolia.'
        : out.lastError ?? 'Anchor retry did not complete.',
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
