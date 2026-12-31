import { defaultAnchorLabel, formatAnchorReferenceCode } from './blockchainAnchors';
import type { AnchorPanelItem } from '@/components/ui/TenancyBlockchainPanel';

interface DbAnchorRow {
  id: string;
  recordType: AnchorPanelItem['recordType'];
  entityId: string;
  label: string;
  payloadHash: string;
  txHash: string | null;
  status: 'PENDING' | 'BROADCAST' | 'CONFIRMED' | 'FAILED';
  blockNumber: number | null;
  blockTimestamp: Date | null;
  lastError: string | null;
  createdAt: Date;
}

interface LegacyAgreementAnchorFields {
  id: string;
  contentHash: string | null;
  txHash: string | null;
  signedAt: Date | null;
  createdAt: Date;
}

/**
 * Maps BlockchainAnchor DB rows into TenancyBlockchainPanel items, including
 * the backwards-compatible legacy Agreement.contentHash fallback when no
 * dedicated AGREEMENT_TEXT anchor row exists yet.
 */
export function buildTenancyAnchorItems(
  blockchainAnchors: DbAnchorRow[],
  agreement?: LegacyAgreementAnchorFields | null,
): AnchorPanelItem[] {
  const items: AnchorPanelItem[] = blockchainAnchors.map((a) => ({
    id: a.id,
    referenceCode: formatAnchorReferenceCode(a.id),
    recordType: a.recordType,
    entityId: a.entityId,
    label: a.label,
    payloadHash: a.payloadHash,
    txHash: a.txHash,
    status: a.status,
    blockNumber: a.blockNumber,
    blockTimestamp: a.blockTimestamp?.toISOString() ?? null,
    lastError: a.lastError,
    createdAt: a.createdAt.toISOString(),
    isLegacyFallback: false,
  }));

  if (
    !items.some((a) => a.recordType === 'AGREEMENT_TEXT') &&
    agreement?.contentHash
  ) {
    items.unshift({
      id: `legacy-${agreement.id}`,
      referenceCode: formatAnchorReferenceCode(agreement.id),
      recordType: 'AGREEMENT_TEXT',
      entityId: agreement.id,
      label: defaultAnchorLabel('AGREEMENT_TEXT'),
      payloadHash: agreement.contentHash.toLowerCase(),
      txHash: agreement.txHash,
      status: agreement.txHash ? 'LEGACY' : 'PENDING',
      blockNumber: null,
      blockTimestamp: null,
      lastError: null,
      createdAt: (agreement.signedAt ?? agreement.createdAt).toISOString(),
      isLegacyFallback: true,
    });
  }

  return items;
}
