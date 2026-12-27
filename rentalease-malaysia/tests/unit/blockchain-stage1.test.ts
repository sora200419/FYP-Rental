import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  computeConditionReportHash,
  computeDepositSettlementHash,
  computeSignatureProofHash,
  maskMalaysianIc,
  parseVerifyQuery,
  sha256Buffer,
  sha256Text,
} from '@/lib/evidenceHash';
import { buildOnChainPayload, parseOnChainPayload } from '@/lib/blockchain';

describe('Blockchain Stage 1: pure evidence hashing helpers', () => {
  it('computes identical canonicalJson regardless of object key order', () => {
    const a = { z: 1, nested: { b: 'two', a: 'one' }, list: [{ y: 2, x: 1 }] };
    const b = { nested: { a: 'one', b: 'two' }, list: [{ x: 1, y: 2 }], z: 1 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
  });

  it('produces matching 64-char lowercase SHA-256 digests for buffer and text', () => {
    const text = 'RentalEase Malaysia Stage 1';
    const bufHash = sha256Buffer(Buffer.from(text, 'utf8'));
    const txtHash = sha256Text(text);
    expect(bufHash).toBe(txtHash);
    expect(bufHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('uses fileSha256 directly for signature proofs when present, and falls back deterministically', () => {
    const rawDigest = sha256Text('signed-pdf-bytes').toUpperCase();
    expect(
      computeSignatureProofHash({
        fileSha256: rawDigest,
        agreementId: 'ag-1',
        proofId: 'pr-1',
        originalName: 'signed.pdf',
        mimeType: 'application/pdf',
        fileSize: 1234,
        reviewedAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
    ).toBe(rawDigest.toLowerCase());

    const fallbackA = computeSignatureProofHash({
      fileSha256: null,
      agreementId: 'ag-1',
      proofId: 'pr-1',
      originalName: 'signed.pdf',
      mimeType: 'application/pdf',
      fileSize: 1234,
      reviewedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    const fallbackB = computeSignatureProofHash({
      fileSha256: null,
      agreementId: 'ag-1',
      proofId: 'pr-1',
      originalName: 'signed.pdf',
      mimeType: 'application/pdf',
      fileSize: 1234,
      reviewedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    expect(fallbackA).toBe(fallbackB);
    expect(fallbackA).toMatch(/^[a-f0-9]{64}$/);
  });

  it('computes order-invariant condition report hashes and detects meter reading tampering', () => {
    const base = {
      id: 'cr-1',
      tenancyId: 't-1',
      type: 'MOVE_IN',
      status: 'ACCEPTED',
      notes: 'Clean room',
      counterNote: null,
      electricityMeterKwh: 100.5,
      waterMeterM3: 20.1,
      meterNotes: 'Main riser',
      reviewedAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    const photo1 = {
      id: 'p-1',
      room: 'Kitchen',
      caption: null,
      fileSha256: sha256Text('photo-1'),
      publicId: 'cond/p1',
      capturedAt: new Date('2026-01-01T08:00:00.000Z'),
      cameraModel: 'iPhone 15',
    };
    const photo2 = {
      id: 'p-2',
      room: 'Master',
      caption: 'Wall ok',
      fileSha256: sha256Text('photo-2'),
      publicId: 'cond/p2',
      capturedAt: null,
      cameraModel: null,
    };

    const h1 = computeConditionReportHash({
      ...base,
      photos: [photo1, photo2],
      checklistItems: [
        { area: 'Kitchen', completionReason: 'PHOTO_UPLOADED' },
        { area: 'Bathroom', completionReason: 'NO_ISSUE_OBSERVED' },
      ],
    });
    const h2 = computeConditionReportHash({
      ...base,
      electricityMeterKwh: '100.50',
      photos: [photo2, photo1],
      checklistItems: [
        { area: 'Bathroom', completionReason: 'NO_ISSUE_OBSERVED' },
        { area: 'Kitchen', completionReason: 'PHOTO_UPLOADED' },
      ],
    });
    expect(h1).toBe(h2);

    const tampered = computeConditionReportHash({
      ...base,
      electricityMeterKwh: 101.5,
      photos: [photo1, photo2],
      checklistItems: [
        { area: 'Kitchen', completionReason: 'PHOTO_UPLOADED' },
        { area: 'Bathroom', completionReason: 'NO_ISSUE_OBSERVED' },
      ],
    });
    expect(tampered).not.toBe(h1);
  });

  it('computes order-invariant deposit settlement hashes and detects amount tampering', () => {
    const base = {
      id: 'dr-1',
      tenancyId: 't-1',
      originalAmount: 3600,
      refundAmount: 3200,
      status: 'PAID',
      paidAt: new Date('2026-12-31T00:00:00.000Z'),
      paidProofSha256: sha256Text('refund-slip'),
    };
    const d1 = {
      id: 'd-1',
      reason: 'Painting',
      amount: 250,
      status: 'ACCEPTED',
      tenantDisputeNote: null,
      photoIds: '["p-1"]',
    };
    const d2 = {
      id: 'd-2',
      reason: 'Cleaning',
      amount: 150,
      status: 'ACCEPTED',
      tenantDisputeNote: null,
      photoIds: '[]',
    };

    const h1 = computeDepositSettlementHash({ ...base, deductions: [d1, d2] });
    const h2 = computeDepositSettlementHash({
      ...base,
      originalAmount: '3600.00',
      deductions: [d2, d1],
    });
    expect(h1).toBe(h2);

    const tampered = computeDepositSettlementHash({
      ...base,
      refundAmount: 3300,
      deductions: [d1, d2],
    });
    expect(tampered).not.toBe(h1);
  });

  it('masks Malaysian IC numbers safely for PDPA redaction', () => {
    expect(maskMalaysianIc('850412-14-5671')).toBe('******-**-5671');
    expect(maskMalaysianIc('960823105432')).toBe('******-**-5432');
    expect(maskMalaysianIc(null)).toBe('—');
    expect(maskMalaysianIc('')).toBe('—');
  });

  it('parses txHash, bare SHA-256, and prefixed SHA-256 queries accurately', () => {
    const hash = sha256Text('hello');
    const txHash = `0x${'ab'.repeat(32)}`;
    expect(parseVerifyQuery(txHash)).toEqual({ kind: 'txHash', value: txHash });
    expect(parseVerifyQuery(hash.toUpperCase())).toEqual({ kind: 'sha256', value: hash });
    expect(parseVerifyQuery(`sha256:${hash}`)).toEqual({ kind: 'sha256', value: hash });
    expect(parseVerifyQuery(`RentalEase:sha256:${hash}`)).toEqual({
      kind: 'sha256',
      value: hash,
    });
    expect(parseVerifyQuery(`RentalEase:v1:CONDITION_REPORT:sha256:${hash}`)).toEqual({
      kind: 'sha256',
      value: hash,
    });
    expect(parseVerifyQuery('not-a-hash')).toBeNull();
    expect(parseVerifyQuery('')).toBeNull();
  });

  it('builds and parses legacy and v1 multi-milestone on-chain payloads', () => {
    const hash = sha256Text('doc');
    const legacy = buildOnChainPayload(hash, 'AGREEMENT_TEXT');
    expect(legacy.prefix).toBe('RentalEase:sha256:');
    expect(legacy.message).toBe(`RentalEase:sha256:${hash}`);
    expect(parseOnChainPayload(legacy.message)).toEqual({
      recordType: 'AGREEMENT_TEXT',
      hash,
    });

    const v1 = buildOnChainPayload(hash, 'CONDITION_REPORT');
    expect(v1.prefix).toBe('RentalEase:v1:CONDITION_REPORT:sha256:');
    expect(parseOnChainPayload(v1.message)).toEqual({
      recordType: 'CONDITION_REPORT',
      hash,
    });

    expect(parseOnChainPayload('Random:tx:data')).toBeNull();
  });
});
