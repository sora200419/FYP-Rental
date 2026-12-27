// Server-only orchestration for multi-milestone BlockchainAnchor persistence,
// retries, receipt confirmation caching, integrity recomputation, and cron catch-up.
import { prisma } from './prisma';
import {
  anchorRecordToBlockchain,
  buildOnChainPayload,
  isSepoliaConfigured,
  verifyTransactionOnSepolia,
  type BlockchainRecordType,
  type SepoliaVerificationResult,
} from './blockchain';
import {
  computeConditionReportHash,
  computeDepositSettlementHash,
  computeSignatureProofHash,
  sha256Text,
} from './evidenceHash';
import type { AnchorRecordType, AnchorStatus, BlockchainAnchor } from '@prisma/client';

export const MAX_ANCHOR_ATTEMPTS = 5;

export function sanitizeAnchorError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  return raw
    .replace(/(0x)?[a-fA-F0-9]{64,}/g, '[redacted-hex]')
    .replace(/https?:\/\/\S+/g, '[rpc-url]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

export function formatAnchorReferenceCode(id: string): string {
  const cleaned = id.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();
  return `RE-ANCHOR-${cleaned || 'RECORD'}`;
}

export function defaultAnchorLabel(
  recordType: BlockchainRecordType,
  subType?: string | null,
): string {
  switch (recordType) {
    case 'AGREEMENT_TEXT':
      return 'Digital Tenancy Agreement';
    case 'SIGNATURE_PROOF':
      return 'Approved Signed Copy (PDF/Scan)';
    case 'CONDITION_REPORT':
      if (subType === 'MOVE_IN') return 'Move-In Condition Report Snapshot';
      if (subType === 'MOVE_OUT') return 'Move-Out Condition Report Snapshot';
      return 'Inspection Condition Report Snapshot';
    case 'DEPOSIT_SETTLEMENT':
      return 'Deposit Settlement Snapshot';
    case 'STAMP_CERTIFICATE':
      return 'LHDN Stamp Duty Certificate (e-Duti Setem)';
    default:
      return 'Tenancy Evidence Record';
  }
}

export async function createAndBroadcastAnchor(input: {
  tenancyId: string;
  recordType: BlockchainRecordType;
  entityId: string;
  label: string;
  payloadHash: string;
}): Promise<BlockchainAnchor> {
  const normalizedHash = input.payloadHash.trim().toLowerCase();
  const { prefix } = buildOnChainPayload(normalizedHash, input.recordType);

  const existing = await prisma.blockchainAnchor.findUnique({
    where: {
      recordType_entityId: {
        recordType: input.recordType as AnchorRecordType,
        entityId: input.entityId,
      },
    },
  });

  if (existing?.txHash && (existing.status === 'BROADCAST' || existing.status === 'CONFIRMED')) {
    return existing;
  }

  const baseAnchor = existing
    ? existing
    : await prisma.blockchainAnchor.upsert({
        where: {
          recordType_entityId: {
            recordType: input.recordType as AnchorRecordType,
            entityId: input.entityId,
          },
        },
        create: {
          tenancyId: input.tenancyId,
          recordType: input.recordType as AnchorRecordType,
          entityId: input.entityId,
          label: input.label,
          payloadHash: normalizedHash,
          payloadPrefix: prefix,
          network: 'sepolia',
          status: 'PENDING',
        },
        update: {},
      });

  if (baseAnchor.txHash && (baseAnchor.status === 'BROADCAST' || baseAnchor.status === 'CONFIRMED')) {
    return baseAnchor;
  }

  if (!isSepoliaConfigured()) {
    return prisma.blockchainAnchor.update({
      where: { id: baseAnchor.id },
      data: {
        status: 'PENDING',
        lastError: 'Sepolia RPC or anchoring wallet is not configured.',
      },
    });
  }

  const now = new Date();
  try {
    const broadcast = await anchorRecordToBlockchain(
      baseAnchor.payloadHash,
      baseAnchor.recordType as BlockchainRecordType,
    );

    const updated = await prisma.blockchainAnchor.update({
      where: { id: baseAnchor.id },
      data: {
        txHash: broadcast.txHash,
        payloadPrefix: broadcast.payloadPrefix,
        signerAddress: broadcast.signerAddress,
        status: 'BROADCAST',
        attempts: { increment: 1 },
        lastAttemptAt: now,
        lastError: null,
      },
    });

    if (baseAnchor.recordType === 'AGREEMENT_TEXT') {
      await prisma.agreement
        .updateMany({
          where: { id: baseAnchor.entityId },
          data: { txHash: broadcast.txHash },
        })
        .catch(() => null);
    }

    return updated;
  } catch (err) {
    console.error('[BlockchainAnchor] Broadcast failed:', {
      recordType: baseAnchor.recordType,
      entityId: baseAnchor.entityId,
      error: sanitizeAnchorError(err),
    });

    return prisma.blockchainAnchor.update({
      where: { id: baseAnchor.id },
      data: {
        status: 'FAILED',
        attempts: { increment: 1 },
        lastAttemptAt: now,
        lastError: sanitizeAnchorError(err),
      },
    });
  }
}

export async function syncAnchorReceipt(
  anchor: Pick<
    BlockchainAnchor,
    'id' | 'txHash' | 'payloadHash' | 'status' | 'blockNumber' | 'blockTimestamp'
  >,
): Promise<SepoliaVerificationResult | null> {
  if (!anchor.txHash) return null;

  const result = await verifyTransactionOnSepolia(anchor.txHash, anchor.payloadHash);

  if (result.status === 'VERIFIED' && result.blockNumber !== null) {
    await prisma.blockchainAnchor
      .updateMany({
        where: { id: anchor.id },
        data: {
          status: 'CONFIRMED',
          blockNumber: result.blockNumber,
          blockTimestamp: result.blockTimestamp ? new Date(result.blockTimestamp) : null,
          lastError: null,
        },
      })
      .catch(() => null);
  }

  return result;
}

export async function retryOrSyncAnchor(anchorId: string): Promise<{
  anchor: BlockchainAnchor | null;
  chain: SepoliaVerificationResult | null;
}> {
  const anchor = await prisma.blockchainAnchor.findUnique({
    where: { id: anchorId },
  });
  if (!anchor) return { anchor: null, chain: null };

  if (anchor.txHash) {
    const chain = await syncAnchorReceipt(anchor);
    const refreshed = await prisma.blockchainAnchor.findUnique({
      where: { id: anchorId },
    });
    return { anchor: refreshed ?? anchor, chain };
  }

  const updated = await createAndBroadcastAnchor({
    tenancyId: anchor.tenancyId,
    recordType: anchor.recordType as BlockchainRecordType,
    entityId: anchor.entityId,
    label: anchor.label,
    payloadHash: anchor.payloadHash,
  });

  return { anchor: updated, chain: null };
}

export async function recomputeAnchorIntegrity(anchor: {
  recordType: AnchorRecordType | BlockchainRecordType;
  entityId: string;
  payloadHash: string;
}): Promise<{ dbIntegrityValid: boolean; recomputedHash: string | null }> {
  let recomputedHash: string | null = null;

  if (anchor.recordType === 'AGREEMENT_TEXT') {
    const agreement = await prisma.agreement.findUnique({
      where: { id: anchor.entityId },
      select: { rawContent: true },
    });
    if (agreement) {
      recomputedHash = sha256Text(agreement.rawContent);
    }
  } else if (anchor.recordType === 'SIGNATURE_PROOF') {
    const proof = await prisma.agreementSignatureProof.findUnique({
      where: { id: anchor.entityId },
      select: {
        id: true,
        agreementId: true,
        originalName: true,
        mimeType: true,
        fileSize: true,
        fileSha256: true,
        reviewedAt: true,
      },
    });
    if (proof) {
      recomputedHash = computeSignatureProofHash({
        fileSha256: proof.fileSha256,
        agreementId: proof.agreementId,
        proofId: proof.id,
        originalName: proof.originalName,
        mimeType: proof.mimeType,
        fileSize: proof.fileSize,
        reviewedAt: proof.reviewedAt,
      });
    }
  } else if (anchor.recordType === 'CONDITION_REPORT') {
    const report = await prisma.conditionReport.findUnique({
      where: { id: anchor.entityId },
      select: {
        id: true,
        tenancyId: true,
        type: true,
        status: true,
        notes: true,
        counterNote: true,
        electricityMeterKwh: true,
        waterMeterM3: true,
        meterNotes: true,
        reviewedAt: true,
        photos: {
          select: {
            id: true,
            room: true,
            caption: true,
            fileSha256: true,
            publicId: true,
            capturedAt: true,
            cameraModel: true,
          },
        },
        checklistItems: {
          select: {
            area: true,
            completionReason: true,
          },
        },
      },
    });
    if (report) {
      recomputedHash = computeConditionReportHash(report);
    }
  } else if (anchor.recordType === 'DEPOSIT_SETTLEMENT') {
    const refund = await prisma.depositRefund.findUnique({
      where: { id: anchor.entityId },
      select: {
        id: true,
        tenancyId: true,
        originalAmount: true,
        refundAmount: true,
        status: true,
        paidAt: true,
        paidProofSha256: true,
        deductions: {
          select: {
            id: true,
            reason: true,
            amount: true,
            status: true,
            tenantDisputeNote: true,
            photoIds: true,
          },
        },
      },
    });
    if (refund) {
      recomputedHash = computeDepositSettlementHash(refund);
    }
  } else if (anchor.recordType === 'STAMP_CERTIFICATE') {
    const agreement = await prisma.agreement.findUnique({
      where: { id: anchor.entityId },
      select: { stampCertificateSha256: true },
    });
    if (agreement?.stampCertificateSha256) {
      recomputedHash = agreement.stampCertificateSha256.toLowerCase();
    }
  }

  return {
    dbIntegrityValid:
      recomputedHash !== null &&
      recomputedHash.toLowerCase() === anchor.payloadHash.toLowerCase(),
    recomputedHash,
  };
}

export async function processPendingAnchorsForCron(): Promise<{
  anchorsRetried: number;
  anchorsConfirmed: number;
}> {
  if (!isSepoliaConfigured()) {
    return { anchorsRetried: 0, anchorsConfirmed: 0 };
  }

  let anchorsRetried = 0;
  let anchorsConfirmed = 0;

  // 1. Retry up to 10 PENDING/FAILED anchors that still lack a txHash.
  const pendingAnchors = await prisma.blockchainAnchor.findMany({
    where: {
      txHash: null,
      status: { in: ['PENDING', 'FAILED'] as AnchorStatus[] },
      attempts: { lt: MAX_ANCHOR_ATTEMPTS },
    },
    orderBy: [{ lastAttemptAt: 'asc' }, { createdAt: 'asc' }],
    take: 10,
  });

  for (const anchor of pendingAnchors) {
    try {
      const updated = await createAndBroadcastAnchor({
        tenancyId: anchor.tenancyId,
        recordType: anchor.recordType as BlockchainRecordType,
        entityId: anchor.entityId,
        label: anchor.label,
        payloadHash: anchor.payloadHash,
      });
      if (updated.txHash) {
        anchorsRetried += 1;
      }
    } catch (err) {
      console.error('[cron] Retry anchor failed:', anchor.id, sanitizeAnchorError(err));
    }
  }

  // 2. Backfill up to 5 legacy signed/pending-proof agreements missing a txHash.
  const legacyAgreements = await prisma.agreement.findMany({
    where: {
      status: { in: ['PENDING_SIGNATURE_PROOF', 'SIGNED'] },
      contentHash: { not: null },
      txHash: null,
    },
    select: {
      id: true,
      tenancyId: true,
      contentHash: true,
    },
    take: 5,
  });

  for (const ag of legacyAgreements) {
    if (!ag.contentHash) continue;
    try {
      const existing = await prisma.blockchainAnchor.findUnique({
        where: {
          recordType_entityId: {
            recordType: 'AGREEMENT_TEXT',
            entityId: ag.id,
          },
        },
        select: { id: true },
      });
      if (existing) continue;

      const created = await createAndBroadcastAnchor({
        tenancyId: ag.tenancyId,
        recordType: 'AGREEMENT_TEXT',
        entityId: ag.id,
        label: defaultAnchorLabel('AGREEMENT_TEXT'),
        payloadHash: ag.contentHash,
      });
      if (created.txHash) {
        anchorsRetried += 1;
      }
    } catch (err) {
      console.error('[cron] Backfill agreement anchor failed:', ag.id, sanitizeAnchorError(err));
    }
  }

  // 3. Check receipts for up to 15 BROADCAST anchors and cache confirmed block metadata.
  const broadcastAnchors = await prisma.blockchainAnchor.findMany({
    where: {
      status: 'BROADCAST',
      txHash: { not: null },
    },
    orderBy: { updatedAt: 'asc' },
    take: 15,
    select: {
      id: true,
      txHash: true,
      payloadHash: true,
      status: true,
      blockNumber: true,
      blockTimestamp: true,
    },
  });

  for (const anchor of broadcastAnchors) {
    try {
      const res = await syncAnchorReceipt(anchor);
      if (res?.status === 'VERIFIED' && res.blockNumber !== null) {
        anchorsConfirmed += 1;
      }
    } catch (err) {
      console.error('[cron] Sync anchor receipt failed:', anchor.id, sanitizeAnchorError(err));
    }
  }

  return { anchorsRetried, anchorsConfirmed };
}
