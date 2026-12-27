// Public PDPA-safe verification portal endpoint (zero auth required).
// Supports GET /api/verify/public?q=<sha256-or-txHash>
// and POST /api/verify/public with { query: string }.
// NEVER returns personal data (names, emails, phones, ICs, addresses, amounts).
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { enforceLimit, publicVerifyRateLimit } from '@/lib/ratelimit';
import { extractClientIp } from '@/lib/requestIp';
import { parseVerifyQuery } from '@/lib/evidenceHash';
import {
  verifyTransactionOnSepolia,
  type BlockchainRecordType,
  type SepoliaVerificationResult,
} from '@/lib/blockchain';
import {
  defaultAnchorLabel,
  formatAnchorReferenceCode,
} from '@/lib/blockchainAnchors';

export const dynamic = 'force-dynamic';

type PublicVerifyMatch = {
  recordType: BlockchainRecordType;
  label: string;
  referenceCode: string;
  payloadHash: string;
  txHash: string | null;
  anchorStatus: 'PENDING' | 'BROADCAST' | 'CONFIRMED' | 'FAILED' | 'LEGACY';
  recordedAt: string;
  anchorId: string | null;
  cachedBlockNumber: number | null;
  cachedBlockTimestamp: string | null;
};

async function findMatchingRecord(
  kind: 'txHash' | 'sha256',
  value: string,
): Promise<PublicVerifyMatch | null> {
  // 1. Primary lookup: BlockchainAnchor table
  const anchor = await prisma.blockchainAnchor.findFirst({
    where: kind === 'txHash' ? { txHash: value } : { payloadHash: value },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      recordType: true,
      label: true,
      payloadHash: true,
      txHash: true,
      status: true,
      blockNumber: true,
      blockTimestamp: true,
      createdAt: true,
    },
  });

  if (anchor) {
    return {
      recordType: anchor.recordType as BlockchainRecordType,
      label: anchor.label,
      referenceCode: formatAnchorReferenceCode(anchor.id),
      payloadHash: anchor.payloadHash,
      txHash: anchor.txHash,
      anchorStatus: anchor.status,
      recordedAt: anchor.createdAt.toISOString(),
      anchorId: anchor.id,
      cachedBlockNumber: anchor.blockNumber,
      cachedBlockTimestamp: anchor.blockTimestamp?.toISOString() ?? null,
    };
  }

  // 2. Fallback lookup: legacy Agreement records without a BlockchainAnchor row
  const agreement = await prisma.agreement.findFirst({
    where: kind === 'txHash' ? { txHash: value } : { contentHash: value },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      contentHash: true,
      txHash: true,
      signedAt: true,
      createdAt: true,
    },
  });

  if (agreement && agreement.contentHash) {
    return {
      recordType: 'AGREEMENT_TEXT',
      label: defaultAnchorLabel('AGREEMENT_TEXT'),
      referenceCode: formatAnchorReferenceCode(agreement.id),
      payloadHash: agreement.contentHash.toLowerCase(),
      txHash: agreement.txHash,
      anchorStatus: agreement.txHash ? 'LEGACY' : 'PENDING',
      recordedAt: (agreement.signedAt ?? agreement.createdAt).toISOString(),
      anchorId: null,
      cachedBlockNumber: null,
      cachedBlockTimestamp: null,
    };
  }

  // 3. Fallback lookup: approved signed copy PDF/scan SHA-256 hash
  if (kind === 'sha256') {
    const proof = await prisma.agreementSignatureProof.findFirst({
      where: {
        fileSha256: value,
        status: 'APPROVED',
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fileSha256: true,
        reviewedAt: true,
        createdAt: true,
      },
    });

    if (proof?.fileSha256) {
      return {
        recordType: 'SIGNATURE_PROOF',
        label: defaultAnchorLabel('SIGNATURE_PROOF'),
        referenceCode: formatAnchorReferenceCode(proof.id),
        payloadHash: proof.fileSha256.toLowerCase(),
        txHash: null,
        anchorStatus: 'PENDING',
        recordedAt: (proof.reviewedAt ?? proof.createdAt).toISOString(),
        anchorId: null,
        cachedBlockNumber: null,
        cachedBlockTimestamp: null,
      };
    }

    const stampedAgreement = await prisma.agreement.findFirst({
      where: { stampCertificateSha256: value },
      orderBy: { stampedAt: 'desc' },
      select: {
        id: true,
        stampCertificateSha256: true,
        stampedAt: true,
        createdAt: true,
      },
    });

    if (stampedAgreement?.stampCertificateSha256) {
      return {
        recordType: 'STAMP_CERTIFICATE',
        label: defaultAnchorLabel('STAMP_CERTIFICATE'),
        referenceCode: formatAnchorReferenceCode(stampedAgreement.id),
        payloadHash: stampedAgreement.stampCertificateSha256.toLowerCase(),
        txHash: null,
        anchorStatus: 'PENDING',
        recordedAt: (stampedAgreement.stampedAt ?? stampedAgreement.createdAt).toISOString(),
        anchorId: null,
        cachedBlockNumber: null,
        cachedBlockTimestamp: null,
      };
    }
  }

  return null;
}

async function handlePublicVerify(request: NextRequest, rawQuery: string) {
  const ip = extractClientIp(request.headers) ?? 'unknown';
  const rate = await enforceLimit(
    publicVerifyRateLimit,
    ip,
    'Too many verification requests. Please wait a few minutes and try again.',
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: rate.message },
      { status: 429, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = parseVerifyQuery(rawQuery);
  if (!parsed) {
    return NextResponse.json(
      {
        error:
          'Enter a valid 64-character SHA-256 hash or a 0x Ethereum Sepolia transaction hash.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const match = await findMatchingRecord(parsed.kind, parsed.value);

  if (!match) {
    if (parsed.kind === 'txHash') {
      const chain = await verifyTransactionOnSepolia(parsed.value, null);
      const foundOnChain =
        chain.status === 'VERIFIED' || chain.status === 'PENDING';

      return NextResponse.json(
        {
          found: foundOnChain,
          queryType: parsed.kind,
          recordType: chain.onChainRecordType ?? null,
          label: chain.onChainRecordType
            ? defaultAnchorLabel(chain.onChainRecordType)
            : null,
          referenceCode: null,
          payloadHash: chain.onChainHash,
          anchorStatus: chain.status === 'VERIFIED' ? 'CONFIRMED' : null,
          recordedAt: chain.blockTimestamp,
          chain,
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return NextResponse.json(
      {
        found: false,
        queryType: parsed.kind,
        recordType: null,
        label: null,
        referenceCode: null,
        payloadHash: parsed.value,
        anchorStatus: null,
        recordedAt: null,
        chain: null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let chain: SepoliaVerificationResult | null = null;
  let anchorStatus = match.anchorStatus;

  if (match.txHash) {
    chain = await verifyTransactionOnSepolia(match.txHash, match.payloadHash);

    if (
      chain.status === 'VERIFIED' &&
      chain.blockNumber !== null &&
      match.anchorId &&
      match.anchorStatus !== 'CONFIRMED'
    ) {
      anchorStatus = 'CONFIRMED';
      await prisma.blockchainAnchor
        .updateMany({
          where: { id: match.anchorId },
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
    } else if (
      chain.status === 'UNCONFIGURED' &&
      match.cachedBlockNumber !== null
    ) {
      chain = {
        ...chain,
        blockNumber: match.cachedBlockNumber,
        blockTimestamp: match.cachedBlockTimestamp,
      };
    }
  }

  return NextResponse.json(
    {
      found: true,
      queryType: parsed.kind,
      recordType: match.recordType,
      label: match.label,
      referenceCode: match.referenceCode,
      payloadHash: match.payloadHash,
      anchorStatus,
      recordedAt: match.recordedAt,
      chain,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q') ?? '';
  return handlePublicVerify(request, q);
}

export async function POST(request: NextRequest) {
  let body: { query?: unknown };
  try {
    body = (await request.json()) as { query?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const query = typeof body.query === 'string' ? body.query : '';
  return handlePublicVerify(request, query);
}
