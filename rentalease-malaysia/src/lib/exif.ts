// Zero-dependency JPEG APP1 EXIF parser + Cloudinary metadata fallback.
// Extracts ONLY capture timestamp and camera make/model.
// Deliberately NEVER reads or stores GPS IFD (0x8825) for PDPA privacy compliance.

export interface PhotoExifData {
  capturedAt: Date | null;
  cameraModel: string | null;
}

const TIFF_TAG_MAKE = 0x010f;
const TIFF_TAG_MODEL = 0x0110;
const TIFF_TAG_DATETIME = 0x0132;
const TIFF_TAG_EXIF_IFD = 0x8769;

const EXIF_TAG_DATETIME_ORIGINAL = 0x9003;
const EXIF_TAG_DATETIME_DIGITIZED = 0x9004;
const EXIF_TAG_OFFSET_TIME = 0x9010;
const EXIF_TAG_OFFSET_TIME_ORIGINAL = 0x9011;
const EXIF_TAG_OFFSET_TIME_DIGITIZED = 0x9012;

const DEFAULT_MALAYSIA_OFFSET = '+08:00';

function cleanAscii(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.replace(/\0+/g, '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : null;
}

export function formatCameraModel(
  makeRaw: string | null | undefined,
  modelRaw: string | null | undefined,
): string | null {
  const make = cleanAscii(makeRaw);
  const model = cleanAscii(modelRaw);
  if (make && model) {
    if (model.toLowerCase().startsWith(make.toLowerCase())) {
      return model;
    }
    return `${make} ${model}`.slice(0, 120);
  }
  return model ?? make ?? null;
}

function normalizeOffset(offsetRaw: string | null | undefined): string {
  const cleaned = cleanAscii(offsetRaw);
  if (!cleaned) return DEFAULT_MALAYSIA_OFFSET;
  if (cleaned === 'Z' || cleaned === 'z') return 'Z';
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(cleaned);
  if (!match) return DEFAULT_MALAYSIA_OFFSET;
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  if (hours > 14 || minutes > 59) return DEFAULT_MALAYSIA_OFFSET;
  return `${match[1]}${match[2]}:${match[3]}`;
}

export function parseExifDateTime(
  dateTimeRaw: string | null | undefined,
  offsetRaw?: string | null,
): Date | null {
  const cleaned = cleanAscii(dateTimeRaw);
  if (!cleaned) return null;

  // Standard EXIF format: "YYYY:MM:DD HH:MM:SS"
  const match = /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(
    cleaned,
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (
    year < 1990 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  const offset = normalizeOffset(match[7] ?? offsetRaw);
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${offset}`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;

  // Guard against calendar rollover (e.g. Feb 31 -> Mar 3)
  const verify = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  if (
    Number.isNaN(verify.getTime()) ||
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() + 1 !== month ||
    verify.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed;
}

function readUint16(buf: Buffer, offset: number, littleEndian: boolean): number | null {
  if (offset < 0 || offset + 2 > buf.length) return null;
  return littleEndian ? buf.readUInt16LE(offset) : buf.readUInt16BE(offset);
}

function readUint32(buf: Buffer, offset: number, littleEndian: boolean): number | null {
  if (offset < 0 || offset + 4 > buf.length) return null;
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
}

function readAsciiTagValue(
  buf: Buffer,
  tiffStart: number,
  entryOffset: number,
  type: number,
  count: number,
  littleEndian: boolean,
): string | null {
  // Type 2 = ASCII string
  if (type !== 2 || count <= 0 || count > 256) return null;
  let valueStart: number;
  if (count <= 4) {
    valueStart = entryOffset + 8;
  } else {
    const rel = readUint32(buf, entryOffset + 8, littleEndian);
    if (rel === null) return null;
    valueStart = tiffStart + rel;
  }
  if (valueStart < tiffStart || valueStart + count > buf.length) return null;
  return cleanAscii(buf.toString('latin1', valueStart, valueStart + count));
}

function parseIfdEntries(
  buf: Buffer,
  tiffStart: number,
  ifdRelOffset: number,
  littleEndian: boolean,
): {
  strings: Map<number, string>;
  pointers: Map<number, number>;
} {
  const strings = new Map<number, string>();
  const pointers = new Map<number, number>();
  const ifdOffset = tiffStart + ifdRelOffset;
  const entryCount = readUint16(buf, ifdOffset, littleEndian);
  if (entryCount === null || entryCount > 256) return { strings, pointers };

  for (let i = 0; i < entryCount; i += 1) {
    const entryOffset = ifdOffset + 2 + i * 12;
    if (entryOffset + 12 > buf.length) break;

    const tag = readUint16(buf, entryOffset, littleEndian);
    const type = readUint16(buf, entryOffset + 2, littleEndian);
    const count = readUint32(buf, entryOffset + 4, littleEndian);
    if (tag === null || type === null || count === null) continue;

    // Never follow GPS IFD (0x8825) or any unknown pointer tags.
    if (tag === TIFF_TAG_EXIF_IFD && (type === 4 || type === 3) && count === 1) {
      const ptr =
        type === 4
          ? readUint32(buf, entryOffset + 8, littleEndian)
          : readUint16(buf, entryOffset + 8, littleEndian);
      if (ptr !== null) pointers.set(tag, ptr);
      continue;
    }

    if (
      tag === TIFF_TAG_MAKE ||
      tag === TIFF_TAG_MODEL ||
      tag === TIFF_TAG_DATETIME ||
      tag === EXIF_TAG_DATETIME_ORIGINAL ||
      tag === EXIF_TAG_DATETIME_DIGITIZED ||
      tag === EXIF_TAG_OFFSET_TIME ||
      tag === EXIF_TAG_OFFSET_TIME_ORIGINAL ||
      tag === EXIF_TAG_OFFSET_TIME_DIGITIZED
    ) {
      const str = readAsciiTagValue(buf, tiffStart, entryOffset, type, count, littleEndian);
      if (str) strings.set(tag, str);
    }
  }

  return { strings, pointers };
}

function parseTiffExif(buf: Buffer, tiffStart: number, tiffEnd: number): PhotoExifData {
  if (tiffStart + 8 > tiffEnd || tiffEnd > buf.length) {
    return { capturedAt: null, cameraModel: null };
  }

  const byteOrder = buf.toString('ascii', tiffStart, tiffStart + 2);
  let littleEndian: boolean;
  if (byteOrder === 'II') littleEndian = true;
  else if (byteOrder === 'MM') littleEndian = false;
  else return { capturedAt: null, cameraModel: null };

  const magic = readUint16(buf, tiffStart + 2, littleEndian);
  if (magic !== 42) return { capturedAt: null, cameraModel: null };

  const ifd0RelOffset = readUint32(buf, tiffStart + 4, littleEndian);
  if (ifd0RelOffset === null || tiffStart + ifd0RelOffset >= tiffEnd) {
    return { capturedAt: null, cameraModel: null };
  }

  const scoped = buf.subarray(0, tiffEnd);
  const ifd0 = parseIfdEntries(scoped, tiffStart, ifd0RelOffset, littleEndian);
  const exifPtr = ifd0.pointers.get(TIFF_TAG_EXIF_IFD);
  const exifIfd =
    exifPtr !== undefined && tiffStart + exifPtr < tiffEnd
      ? parseIfdEntries(scoped, tiffStart, exifPtr, littleEndian)
      : null;

  const make = ifd0.strings.get(TIFF_TAG_MAKE);
  const model = ifd0.strings.get(TIFF_TAG_MODEL);

  const dateOriginal = exifIfd?.strings.get(EXIF_TAG_DATETIME_ORIGINAL);
  const dateDigitized = exifIfd?.strings.get(EXIF_TAG_DATETIME_DIGITIZED);
  const dateModified = ifd0.strings.get(TIFF_TAG_DATETIME);

  const capturedAt =
    parseExifDateTime(dateOriginal, exifIfd?.strings.get(EXIF_TAG_OFFSET_TIME_ORIGINAL)) ??
    parseExifDateTime(dateDigitized, exifIfd?.strings.get(EXIF_TAG_OFFSET_TIME_DIGITIZED)) ??
    parseExifDateTime(dateModified, exifIfd?.strings.get(EXIF_TAG_OFFSET_TIME)) ??
    null;

  return {
    capturedAt,
    cameraModel: formatCameraModel(make, model),
  };
}

/**
 * Extracts capture timestamp and camera model from a JPEG buffer's APP1 EXIF segment.
 * Safely returns `{ capturedAt: null, cameraModel: null }` for non-JPEG or malformed inputs.
 */
export function extractPhotoExifFromBuffer(buffer: Buffer): PhotoExifData {
  try {
    if (!buffer || buffer.length < 12) {
      return { capturedAt: null, cameraModel: null };
    }
    // Check JPEG SOI marker (0xFF 0xD8)
    if (buffer[0] !== 0xff || buffer[1] !== 0xd8) {
      return { capturedAt: null, cameraModel: null };
    }

    let offset = 2;
    while (offset + 4 <= buffer.length) {
      if (buffer[offset] !== 0xff) break;
      // Skip fill bytes (0xFF)
      while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
      if (offset >= buffer.length) break;

      const marker = buffer[offset];
      offset += 1;

      // SOS (Start of Scan) or EOI: metadata segments are finished
      if (marker === 0xda || marker === 0xd9) break;
      // Standalone markers without length
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

      if (offset + 2 > buffer.length) break;
      const segmentLength = buffer.readUInt16BE(offset);
      if (segmentLength < 2) break;
      const segmentStart = offset + 2;
      const segmentEnd = offset + segmentLength;
      if (segmentEnd > buffer.length) break;

      // APP1 marker (0xE1) starting with "Exif\0\0"
      if (
        marker === 0xe1 &&
        segmentStart + 6 <= segmentEnd &&
        buffer.toString('ascii', segmentStart, segmentStart + 6) === 'Exif\0\0'
      ) {
        return parseTiffExif(buffer, segmentStart + 6, segmentEnd);
      }

      offset = segmentEnd;
    }
  } catch {
    // Malformed metadata must never fail photo uploads.
  }
  return { capturedAt: null, cameraModel: null };
}

/**
 * Fallback extractor for Cloudinary's returned `image_metadata` map (e.g. HEIC uploads).
 * Deliberately ignores all GPS fields.
 */
export function extractPhotoExifFromCloudinaryMetadata(
  meta: Record<string, unknown> | null | undefined,
): PhotoExifData {
  if (!meta || typeof meta !== 'object') {
    return { capturedAt: null, cameraModel: null };
  }

  const getStr = (key: string): string | null => {
    const val = meta[key];
    return typeof val === 'string' ? cleanAscii(val) : null;
  };

  const make = getStr('Make');
  const model = getStr('Model');

  const capturedAt =
    parseExifDateTime(getStr('DateTimeOriginal'), getStr('OffsetTimeOriginal')) ??
    parseExifDateTime(getStr('CreateDate'), getStr('OffsetTimeDigitized')) ??
    parseExifDateTime(getStr('DateTimeDigitized'), getStr('OffsetTimeDigitized')) ??
    parseExifDateTime(getStr('ModifyDate'), getStr('OffsetTime')) ??
    parseExifDateTime(getStr('DateTime'), getStr('OffsetTime')) ??
    null;

  return {
    capturedAt,
    cameraModel: formatCameraModel(make, model),
  };
}
