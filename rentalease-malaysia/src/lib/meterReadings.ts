// Validation and usage delta helpers for TNB electricity (kWh) and water (m3) meter readings.

const MAX_METER_READING = 99999999.99;

export type MeterParseResult =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

export function parseMeterReadingInput(
  raw: unknown,
  label: string,
): MeterParseResult {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw === 'string' && raw.trim() === '') {
    return { ok: true, value: null };
  }

  const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: `${label} must be a valid number.` };
  }
  if (parsed < 0) {
    return { ok: false, error: `${label} cannot be negative.` };
  }
  if (parsed > MAX_METER_READING) {
    return { ok: false, error: `${label} exceeds the maximum supported value.` };
  }

  const rounded = Math.round(parsed * 100) / 100;
  return { ok: true, value: rounded };
}

export function computeMeterUsageDelta(
  moveInReading: number | string | null | undefined,
  moveOutReading: number | string | null | undefined,
): number | null {
  if (
    moveInReading === null ||
    moveInReading === undefined ||
    moveOutReading === null ||
    moveOutReading === undefined
  ) {
    return null;
  }
  const start = Number(moveInReading);
  const end = Number(moveOutReading);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) * 100) / 100;
}

export function formatMeterValue(
  value: number | string | null | undefined,
  unit: string,
): string {
  if (value === null || value === undefined) return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `${num.toLocaleString('en-MY', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ${unit}`;
}
