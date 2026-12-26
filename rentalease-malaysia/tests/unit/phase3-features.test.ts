import { describe, expect, it } from 'vitest';
import {
  calculateDurationMonths,
  calculateLateStampingPenalty,
  calculateMalaysianStampDuty,
} from '@/lib/stampDuty';
import {
  extractPhotoExifFromBuffer,
  extractPhotoExifFromCloudinaryMetadata,
  formatCameraModel,
} from '@/lib/exif';
import {
  computeMeterUsageDelta,
  formatMeterValue,
  parseMeterReadingInput,
} from '@/lib/meterReadings';
import { buildReceiptPdfContentDisposition } from '@/lib/pdf/filename';
import { duitNowQrFileHref } from '@/lib/privateFiles';
import { isValidBankAccountNo, normalizeBankAccountNo } from '@/lib/malaysiaBanks';

function buildSyntheticExifJpeg(options: {
  littleEndian: boolean;
  make?: string;
  model?: string;
  dateTimeOriginal?: string;
  offsetTimeOriginal?: string;
  includeGpsPointer?: boolean;
}): Buffer {
  const le = options.littleEndian;
  const writeU16 = (buf: Buffer, off: number, val: number) =>
    le ? buf.writeUInt16LE(val, off) : buf.writeUInt16BE(val, off);
  const writeU32 = (buf: Buffer, off: number, val: number) =>
    le ? buf.writeUInt32LE(val, off) : buf.writeUInt32BE(val, off);

  const ifd0Entries: Array<{ tag: number; type: number; count: number; data: Buffer }> = [];
  const exifEntries: Array<{ tag: number; type: number; count: number; data: Buffer }> = [];

  const asciiBuf = (s: string) => Buffer.from(`${s}\0`, 'ascii');

  if (options.make) {
    const b = asciiBuf(options.make);
    ifd0Entries.push({ tag: 0x010f, type: 2, count: b.length, data: b });
  }
  if (options.model) {
    const b = asciiBuf(options.model);
    ifd0Entries.push({ tag: 0x0110, type: 2, count: b.length, data: b });
  }
  if (options.includeGpsPointer) {
    const b = Buffer.alloc(4);
    writeU32(b, 0, 999);
    ifd0Entries.push({ tag: 0x8825, type: 4, count: 1, data: b });
  }

  if (options.dateTimeOriginal) {
    const b = asciiBuf(options.dateTimeOriginal);
    exifEntries.push({ tag: 0x9003, type: 2, count: b.length, data: b });
  }
  if (options.offsetTimeOriginal) {
    const b = asciiBuf(options.offsetTimeOriginal);
    exifEntries.push({ tag: 0x9011, type: 2, count: b.length, data: b });
  }

  const hasExifIfd = exifEntries.length > 0;
  const ifd0Count = ifd0Entries.length + (hasExifIfd ? 1 : 0);

  const tiffParts: Buffer[] = [];
  const header = Buffer.alloc(8);
  header.write(le ? 'II' : 'MM', 0, 'ascii');
  writeU16(header, 2, 42);
  writeU32(header, 4, 8);
  tiffParts.push(header);

  const ifd0Offset = 8;
  const ifd0Size = 2 + ifd0Count * 12 + 4;
  let extraOffset = ifd0Offset + ifd0Size;

  const extraBuffers: Buffer[] = [];
  const ifd0Buf = Buffer.alloc(ifd0Size);
  writeU16(ifd0Buf, 0, ifd0Count);

  let idx = 0;
  for (const entry of ifd0Entries) {
    const eo = 2 + idx * 12;
    writeU16(ifd0Buf, eo, entry.tag);
    writeU16(ifd0Buf, eo + 2, entry.type);
    writeU32(ifd0Buf, eo + 4, entry.count);
    if (entry.type === 2 && entry.count <= 4) {
      entry.data.copy(ifd0Buf, eo + 8);
    } else if (entry.type === 4 && entry.count === 1) {
      entry.data.copy(ifd0Buf, eo + 8);
    } else {
      writeU32(ifd0Buf, eo + 8, extraOffset);
      extraBuffers.push(entry.data);
      extraOffset += entry.data.length;
    }
    idx += 1;
  }

  if (hasExifIfd) {
    const exifIfdOffset = extraOffset;
    const eo = 2 + idx * 12;
    writeU16(ifd0Buf, eo, 0x8769);
    writeU16(ifd0Buf, eo + 2, 4);
    writeU32(ifd0Buf, eo + 4, 1);
    writeU32(ifd0Buf, eo + 8, exifIfdOffset);

    const exifSize = 2 + exifEntries.length * 12 + 4;
    const exifBuf = Buffer.alloc(exifSize);
    writeU16(exifBuf, 0, exifEntries.length);

    let exifExtraOffset = exifIfdOffset + exifSize;
    const exifExtraBuffers: Buffer[] = [];

    exifEntries.forEach((entry, eIdx) => {
      const eeo = 2 + eIdx * 12;
      writeU16(exifBuf, eeo, entry.tag);
      writeU16(exifBuf, eeo + 2, entry.type);
      writeU32(exifBuf, eeo + 4, entry.count);
      if (entry.count <= 4) {
        entry.data.copy(exifBuf, eeo + 8);
      } else {
        writeU32(exifBuf, eeo + 8, exifExtraOffset);
        exifExtraBuffers.push(entry.data);
        exifExtraOffset += entry.data.length;
      }
    });

    extraBuffers.push(exifBuf, ...exifExtraBuffers);
    extraOffset = exifExtraOffset;
  }

  const tiff = Buffer.concat([header, ifd0Buf, ...extraBuffers]);
  const exifPayload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(exifPayload.length + 2, 2);

  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app1Header,
    exifPayload,
    Buffer.from([0xff, 0xd9]),
  ]);
}

describe('Phase 3: LHDN Stamp Duty Calculator (Finance Act 2024)', () => {
  it('computes Malaysia calendar duration months accurately', () => {
    expect(calculateDurationMonths('2026-01-01T00:00:00+08:00', '2026-12-31T00:00:00+08:00')).toBe(12);
    expect(calculateDurationMonths('2026-01-01T00:00:00+08:00', '2027-01-01T00:00:00+08:00')).toBe(12);
    expect(calculateDurationMonths('2026-01-01T00:00:00+08:00', '2027-01-02T00:00:00+08:00')).toBe(13);
    expect(calculateDurationMonths('2026-01-01T00:00:00+08:00', '2028-12-31T00:00:00+08:00')).toBe(36);
    expect(calculateDurationMonths('2026-01-01T00:00:00+08:00', '2026-01-01T00:00:00+08:00')).toBe(1);
  });

  it('repeals RM 2,400 exemption and charges RM 1/3/5/7 per RM 250 by term band', () => {
    // RM 1,000/mo = RM 12,000/yr => ceil(12000/250) = 48 units
    const y1 = calculateMalaysianStampDuty({ monthlyRent: 1000, durationMonths: 12, extraCopies: 1 });
    expect(y1.band).toBe('UP_TO_1_YEAR');
    expect(y1.originalDuty).toBe(48);
    expect(y1.copyDuty).toBe(10);
    expect(y1.totalDuty).toBe(58);

    const y2 = calculateMalaysianStampDuty({ monthlyRent: 1000, durationMonths: 24, extraCopies: 1 });
    expect(y2.band).toBe('1_TO_3_YEARS');
    expect(y2.originalDuty).toBe(144);
    expect(y2.totalDuty).toBe(154);

    const y4 = calculateMalaysianStampDuty({ monthlyRent: 1000, durationMonths: 48, extraCopies: 0 });
    expect(y4.band).toBe('3_TO_5_YEARS');
    expect(y4.originalDuty).toBe(240);
    expect(y4.totalDuty).toBe(240);

    const y6 = calculateMalaysianStampDuty({ monthlyRent: 1000, durationMonths: 72, extraCopies: 2 });
    expect(y6.band).toBe('OVER_5_YEARS');
    expect(y6.originalDuty).toBe(336);
    expect(y6.copyDuty).toBe(20);
    expect(y6.totalDuty).toBe(356);
  });

  it('applies RM 10 statutory minimum (Section 36CB) for very low annual rent', () => {
    const low = calculateMalaysianStampDuty({ monthlyRent: 100, durationMonths: 12, extraCopies: 1 });
    expect(low.chargeableUnits).toBe(5); // 1200 / 250 = 4.8 -> 5
    expect(low.rawDuty).toBe(5);
    expect(low.minimumApplied).toBe(true);
    expect(low.originalDuty).toBe(10);
    expect(low.totalDuty).toBe(20);

    const zero = calculateMalaysianStampDuty({ monthlyRent: 0, durationMonths: 12 });
    expect(zero.totalDuty).toBe(0);
    expect(zero.minimumApplied).toBe(false);
  });

  it('calculates Section 47A late stamping penalties accurately', () => {
    expect(calculateLateStampingPenalty(100, 0)).toBe(0);
    expect(calculateLateStampingPenalty(100, 30)).toBe(50);
    expect(calculateLateStampingPenalty(800, 45)).toBe(80);
    expect(calculateLateStampingPenalty(200, 91)).toBe(100);
    expect(calculateLateStampingPenalty(800, 120)).toBe(160);
  });
});

describe('Phase 3: JPEG EXIF Parser & Cloudinary Fallback', () => {
  it('parses little-endian EXIF with offset and skips GPS IFD', () => {
    const buf = buildSyntheticExifJpeg({
      littleEndian: true,
      make: 'Apple',
      model: 'iPhone 15 Pro',
      dateTimeOriginal: '2026:12:20 14:30:45',
      offsetTimeOriginal: '+08:00',
      includeGpsPointer: true,
    });
    const exif = extractPhotoExifFromBuffer(buf);
    expect(exif.cameraModel).toBe('Apple iPhone 15 Pro');
    expect(exif.capturedAt?.toISOString()).toBe('2026-12-20T06:30:45.000Z');
  });

  it('parses big-endian EXIF and deduplicates repeated make prefix', () => {
    const buf = buildSyntheticExifJpeg({
      littleEndian: false,
      make: 'Samsung',
      model: 'Samsung SM-S928B',
      dateTimeOriginal: '2026:11:05 09:00:00',
    });
    const exif = extractPhotoExifFromBuffer(buf);
    expect(exif.cameraModel).toBe('Samsung SM-S928B');
    // Defaults to +08:00 Malaysia time when no offset tag is present
    expect(exif.capturedAt?.toISOString()).toBe('2026-11-05T01:00:00.000Z');
  });

  it('returns nulls for non-JPEG or truncated buffers', () => {
    expect(extractPhotoExifFromBuffer(Buffer.from('not a jpeg'))).toEqual({
      capturedAt: null,
      cameraModel: null,
    });
    expect(extractPhotoExifFromBuffer(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x20]))).toEqual({
      capturedAt: null,
      cameraModel: null,
    });
  });

  it('extracts fallback metadata from Cloudinary and deduplicates camera name', () => {
    expect(formatCameraModel('Google', 'Google Pixel 9')).toBe('Google Pixel 9');
    const exif = extractPhotoExifFromCloudinaryMetadata({
      Make: 'Google',
      Model: 'Pixel 9 Pro',
      DateTimeOriginal: '2026:12:01 18:15:00',
      GPSLatitude: '3.1390',
    });
    expect(exif.cameraModel).toBe('Google Pixel 9 Pro');
    expect(exif.capturedAt?.toISOString()).toBe('2026-12-01T10:15:00.000Z');
  });
});

describe('Phase 3: Utility Meter Readings', () => {
  it('validates and rounds meter reading inputs', () => {
    expect(parseMeterReadingInput('', 'TNB')).toEqual({ ok: true, value: null });
    expect(parseMeterReadingInput(null, 'TNB')).toEqual({ ok: true, value: null });
    expect(parseMeterReadingInput('1245.567', 'TNB')).toEqual({ ok: true, value: 1245.57 });
    expect(parseMeterReadingInput(-1, 'TNB').ok).toBe(false);
    expect(parseMeterReadingInput('abc', 'TNB').ok).toBe(false);
    expect(parseMeterReadingInput(999999999, 'TNB').ok).toBe(false);
  });

  it('computes deltas and formats meter values', () => {
    expect(computeMeterUsageDelta(1200.5, 1450.75)).toBe(250.25);
    expect(computeMeterUsageDelta(1200.5, null)).toBeNull();
    expect(formatMeterValue(1200.5, 'kWh')).toContain('1,200.5');
    expect(formatMeterValue(null, 'm³')).toBe('—');
  });
});

describe('Phase 3: Receipt Filename, DuitNow QR Proxy Href & Bank Validation', () => {
  it('builds safe RFC 5987 Content-Disposition headers for rent receipts', () => {
    const header = buildReceiptPdfContentDisposition('RE-RCP-ABCD1234', '2026-12-01T00:00:00.000Z');
    expect(header).toContain('filename="rent-receipt-RE-RCP-ABCD1234-2026-12-01.pdf"');
    expect(header).toContain("filename*=UTF-8''rent-receipt-RE-RCP-ABCD1234-2026-12-01.pdf");
    expect(/^[\x20-\x7e]+$/.test(header)).toBe(true);
  });

  it('encodes landlord ID in private DuitNow QR href', () => {
    expect(duitNowQrFileHref('user/123?x=1')).toBe('/api/files/duitnow-qr/user%2F123%3Fx%3D1');
  });

  it('validates and normalizes Malaysian bank account numbers', () => {
    expect(normalizeBankAccountNo('  1640   1234-5678  ')).toBe('1640 1234-5678');
    expect(isValidBankAccountNo('1640 1234 5678')).toBe(true);
    expect(isValidBankAccountNo('8001234567')).toBe(true);
    expect(isValidBankAccountNo('12345')).toBe(false);
    expect(isValidBankAccountNo('ABC123456')).toBe(false);
    expect(isValidBankAccountNo('12345678901234567890123456')).toBe(false);
  });
});
