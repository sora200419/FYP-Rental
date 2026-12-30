// GET  /api/agreements/[id]/verify-chain — Recomputes SHA-256 of rawContent & verifies against Sepolia.
// POST /api/agreements/[id]/verify-chain — Retries or creates & broadcasts the AGREEMENT_TEXT anchor.
import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { verifyAgreementOnSepolia } from '@/lib/blockchain';
import {
  createAndBroadcastAnchor,
  defaultAnchorLabel,
  retryOrSyncAnchor,
} from '@/lib/blockchainAnchors';
import { anchorRetryRateLimit, enforceLimit } from '@/lib/ratelimit';
import { linkedCorporateOccupantWhere } from '@/lib/corporate-tenancy-access';

function agreementAccessWhere(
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
          tenancy: {
            OR: [
              { room: { property: { landlordId: userId } } },
              { tenantId: userId },
              { authorizedSignatoryUserId: userId },
              ...(allowCorporateOccupant ? [linkedCorporateOccupantWhere(userId)] : []),
            ],
          },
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

  const agreement = await prisma.agreement.findFirst({
    where: agreementAccessWhere(id, session.user.id, isAdmin, true),
    select: {
      id: true,
      rawContent: true,
      contentHash: true,
      txHash: true,
      status: true,
    },
  });

  if (!agreement) {
    return NextResponse.json({ error: 'Agreement not found' }, { status: 404 });
  }

  const recomputedHash = createHash('sha256')
    .update(agreement.rawContent, 'utf8')
    .digest('hex');

  const storedHash = agreement.contentHash ?? null;
  const dbIntegrityValid =
    storedHash !== null && storedHash.toLowerCase() === recomputedHash.toLowerCase();

  let chain:
    | {
        status: 'NOT_ANCHORED';
        message: string;
        txHash: null;
        etherscanUrl: null;
        blockNumber: null;
        blockTimestamp: null;
        onChainHash: null;
        signerMatchesPlatform: null;
      }
    | Awaited<ReturnType<typeof verifyAgreementOnSepolia>>;

  if (!agreement.txHash || !storedHash) {
    chain = {
      status: 'NOT_ANCHORED',
      txHash: null,
      etherscanUrl: null,
      blockNumber: null,
      blockTimestamp: null,
      onChainHash: null,
      signerMatchesPlatform: null,
      message: 'This agreement has not been anchored to Ethereum Sepolia yet.',
    };
  } else {
    chain = await verifyAgreementOnSepolia(agreement.txHash, storedHash);

    if (
      chain.status === 'VERIFIED' &&
      chain.blockNumber !== null &&
      prisma.blockchainAnchor?.updateMany
    ) {
      await prisma.blockchainAnchor
        .updateMany({
          where: {
            recordType: 'AGREEMENT_TEXT',
            entityId: agreement.id,
          },
          data: {
            status: 'CONFIRMED',
            blockNumber: chain.blockNumber,
            blockTimestamp: chain.blockTimestamp
              ? new Date(chain.blockTimestamp)
              : null,
            lastError: null,
          },
        })
        .catch(() => null);
    }
  }

  return NextResponse.json(
    {
      agreementId: agreement.id,
      dbIntegrityValid,
      storedHash,
      recomputedHash,
      chain,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store',
      },
    },
  );
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    anchorRetryRateLimit,
    session.user.id,
    'Too many anchor retry requests. Please wait a few minutes before trying again.',
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: rate.message },
      { status: 429, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  const { id } = await params;
  const isAdmin = session.user.role === 'ADMIN';

  const agreement = await prisma.agreement.findFirst({
    where: agreementAccessWhere(id, session.user.id, isAdmin),
    select: {
      id: true,
      tenancyId: true,
      contentHash: true,
      txHash: true,
      status: true,
    },
  });

  if (!agreement) {
    return NextResponse.json({ error: 'Agreement not found' }, { status: 404 });
  }

  if (!agreement.contentHash) {
    return NextResponse.json(
      { error: 'Agreement must be digitally signed before it can be anchored on-chain.' },
      { status: 409 },
    );
  }

  const existingAnchor = await prisma.blockchainAnchor.findUnique({
    where: {
      recordType_entityId: {
        recordType: 'AGREEMENT_TEXT',
        entityId: agreement.id,
      },
    },
    select: { id: true },
  });

  const anchor = existingAnchor
    ? (await retryOrSyncAnchor(existingAnchor.id)).anchor
    : await createAndBroadcastAnchor({
        tenancyId: agreement.tenancyId,
        recordType: 'AGREEMENT_TEXT',
        entityId: agreement.id,
        label: defaultAnchorLabel('AGREEMENT_TEXT'),
        payloadHash: agreement.contentHash,
      });

  if (!anchor) {
    return NextResponse.json(
      { error: 'Could not update blockchain anchor record.' },
      { status: 500 },
    );
  }

  const effectiveTxHash = anchor.txHash ?? agreement.txHash ?? null;
  const chain = effectiveTxHash
    ? await verifyAgreementOnSepolia(effectiveTxHash, agreement.contentHash)
    : null;

  return NextResponse.json(
    {
      ok: Boolean(effectiveTxHash),
      anchorStatus: anchor.status,
      txHash: effectiveTxHash,
      error: anchor.lastError ?? null,
      chain,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store',
      },
    },
  );
}
