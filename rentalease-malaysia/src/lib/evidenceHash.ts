// Pure evidence hashing and verification helpers (zero DB imports).
import { createHash } from 'node:crypto';

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const TX_HASH_RE = /^0x[a-f0-9]{64}$/i;

export function sha256Buffer(buffer: Buffer | Uint8Array): string {
  return createHash('sha256').update(buffer).digest('hex');
}

export function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function normalizeForCanonicalJson(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.map((item) => normalizeForCanonicalJson(item));
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = normalizeForCanonicalJson(record[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalizeForCanonicalJson(value));
}

export function canonicalSha256(value: unknown): string {
  return sha256Text(canonicalJson(value));
}

function formatDecimalTwo(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return num.toFixed(2);
}

export function computeSignatureProofHash(input: {
  fileSha256?: string | null;
  agreementId: string;
  proofId: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  reviewedAt: Date | null;
}): string {
  if (input.fileSha256 && SHA256_HEX_RE.test(input.fileSha256.trim())) {
    return input.fileSha256.trim().toLowerCase();
  }

  return canonicalSha256({
    schema: 'rentalease.signature-proof.v1',
    agreementId: input.agreementId,
    proofId: input.proofId,
    originalName: input.originalName,
    mimeType: input.mimeType,
    fileSize: input.fileSize,
    reviewedAt: input.reviewedAt ? input.reviewedAt.toISOString() : null,
  });
}

export function computeConditionReportHash(input: {
  id: string;
  tenancyId: string;
  type: string;
  status: string;
  notes: string | null;
  counterNote: string | null;
  electricityMeterKwh: unknown;
  waterMeterM3: unknown;
  meterNotes: string | null;
  reviewedAt: Date | null;
  photos: Array<{
    id: string;
    room: string;
    caption: string | null;
    fileSha256: string | null;
    publicId: string;
    capturedAt: Date | null;
    cameraModel: string | null;
  }>;
  checklistItems: Array<{
    area: string;
    completionReason: string;
  }>;
}): string {
  const photos = [...input.photos]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((photo) => ({
      id: photo.id,
      room: photo.room,
      caption: photo.caption ?? null,
      fileSha256: photo.fileSha256 ? photo.fileSha256.toLowerCase() : null,
      publicId: photo.publicId,
      capturedAt: photo.capturedAt ? photo.capturedAt.toISOString() : null,
      cameraModel: photo.cameraModel ?? null,
    }));

  const checklistItems = [...input.checklistItems]
    .sort((a, b) => a.area.localeCompare(b.area))
    .map((item) => ({
      area: item.area,
      completionReason: item.completionReason,
    }));

  return canonicalSha256({
    schema: 'rentalease.condition-report.v1',
    id: input.id,
    tenancyId: input.tenancyId,
    type: input.type,
    status: input.status,
    notes: input.notes ?? null,
    counterNote: input.counterNote ?? null,
    electricityMeterKwh: formatDecimalTwo(input.electricityMeterKwh),
    waterMeterM3: formatDecimalTwo(input.waterMeterM3),
    meterNotes: input.meterNotes ?? null,
    reviewedAt: input.reviewedAt ? input.reviewedAt.toISOString() : null,
    photos,
    checklistItems,
  });
}

export function computeDepositSettlementHash(input: {
  id: string;
  tenancyId: string;
  originalAmount: unknown;
  refundAmount: unknown;
  status: string;
  paidAt: Date | null;
  paidProofSha256: string | null;
  deductions: Array<{
    id: string;
    reason: string;
    amount: unknown;
    status: string;
    tenantDisputeNote: string | null;
    photoIds: string;
  }>;
}): string {
  const deductions = [...input.deductions]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d) => ({
      id: d.id,
      reason: d.reason,
      amount: formatDecimalTwo(d.amount),
      status: d.status,
      tenantDisputeNote: d.tenantDisputeNote ?? null,
      photoIds: d.photoIds,
    }));

  return canonicalSha256({
    schema: 'rentalease.deposit-settlement.v1',
    id: input.id,
    tenancyId: input.tenancyId,
    originalAmount: formatDecimalTwo(input.originalAmount),
    refundAmount: formatDecimalTwo(input.refundAmount),
    status: input.status,
    paidAt: input.paidAt ? input.paidAt.toISOString() : null,
    paidProofSha256: input.paidProofSha256 ? input.paidProofSha256.toLowerCase() : null,
    deductions,
  });
}

export function maskMalaysianIc(ic: string | null | undefined): string {
  if (!ic || !ic.trim()) return '—';
  const digits = ic.replace(/\D/g, '');
  if (digits.length === 12) {
    return `******-**-${digits.slice(-4)}`;
  }
  if (digits.length >= 4) {
    return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
  }
  return '****';
}

export function parseVerifyQuery(
  raw: string,
): { kind: 'txHash' | 'sha256'; value: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (TX_HASH_RE.test(trimmed)) {
    return { kind: 'txHash', value: trimmed.toLowerCase() };
  }

  let candidate = trimmed;
  const v1Prefix = /^RentalEase:v1:[A-Z_]+:sha256:/i;
  if (v1Prefix.test(candidate)) {
    candidate = candidate.replace(v1Prefix, '');
  } else if (/^RentalEase:sha256:/i.test(candidate)) {
    candidate = candidate.replace(/^RentalEase:sha256:/i, '');
  } else if (/^sha256:/i.test(candidate)) {
    candidate = candidate.replace(/^sha256:/i, '');
  }

  if (SHA256_HEX_RE.test(candidate)) {
    return { kind: 'sha256', value: candidate.toLowerCase() };
  }

  return null;
}
