// Keeps Malaysian IC (MyKad/NRIC) numbers out of text sent to the AI model.
// Each distinct number is swapped for a placeholder such as [[IC_1]] before
// the request, and swapped back (in full or masked) in the model's output.

// 12 digits as YYMMDD-PB-###G, with matching separator (dash, space, slash, or none),
// not preceded by a digit or '+' (so +6011... international phone numbers are skipped).
const IC_NUMBER = /(?<![\d+])(\d{6})([- /]?)(\d{2})\2(\d{4})(?!\d)/g;
const PLACEHOLDER = /\[\[\s*IC_(\d+)\s*\]\]/g;
const MAX_DAYS_PER_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export type IcRestoreMode = 'full' | 'masked';

export function isValidMalaysianIcParts(yymmdd: string, pb: string): boolean {
  if (!/^\d{6}$/.test(yymmdd) || !/^\d{2}$/.test(pb)) return false;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12) return false;
  // Two-digit years cannot distinguish 1900 vs 2000; treat yy % 4 === 0 as leap year.
  const maxDay = mm === 2 ? (yy % 4 === 0 ? 29 : 28) : MAX_DAYS_PER_MONTH[mm - 1];
  if (dd < 1 || dd > maxDay) return false;

  const pbNum = Number(pb);
  return (
    (pbNum >= 1 && pbNum <= 16) ||
    (pbNum >= 21 && pbNum <= 59) ||
    (pbNum >= 60 && pbNum <= 68) ||
    pbNum === 71 ||
    pbNum === 72 ||
    (pbNum >= 74 && pbNum <= 79) ||
    (pbNum >= 82 && pbNum <= 93) ||
    pbNum === 98 ||
    pbNum === 99
  );
}

export function normalizeMalaysianIc(value: string): string {
  return value.replace(/[-\s]/g, '').trim();
}

export function isValidMalaysianIc(value: string): boolean {
  const digits = normalizeMalaysianIc(value);
  if (!/^\d{12}$/.test(digits)) return false;
  return isValidMalaysianIcParts(digits.slice(0, 6), digits.slice(6, 8));
}

export function formatMalaysianIcInput(
  raw: string,
  cursorPos: number | null,
): { formatted: string; cursor: number } {
  const digits = raw.replace(/\D/g, '').slice(0, 12);
  let formatted = digits;
  if (digits.length > 8) {
    formatted = `${digits.slice(0, 6)}-${digits.slice(6, 8)}-${digits.slice(8)}`;
  } else if (digits.length > 6) {
    formatted = `${digits.slice(0, 6)}-${digits.slice(6)}`;
  }

  if (cursorPos === null) {
    return { formatted, cursor: formatted.length };
  }

  const digitsBeforeCursor = raw.slice(0, cursorPos).replace(/\D/g, '').length;
  let cursor = digitsBeforeCursor;
  if (digitsBeforeCursor > 8) cursor += 2;
  else if (digitsBeforeCursor > 6) cursor += 1;
  return { formatted, cursor: Math.min(cursor, formatted.length) };
}

export function stripIcPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER, '[redacted-tag]');
}

export function maskIcNumber(ic: string): string {
  const digits = ic.replace(/\D/g, '');
  return `******-**-${digits.slice(-4)}`;
}

export function redactIcNumbers(
  text: string,
  options?: { exemptValues?: ReadonlyArray<string | null | undefined> },
): {
  text: string;
  count: number;
  restore: (output: string, mode: IcRestoreMode) => string;
} {
  const exemptDigits = new Set<string>();
  for (const val of options?.exemptValues ?? []) {
    if (!val) continue;
    const digits = val.replace(/\D/g, '');
    if (digits) exemptDigits.add(digits);
  }

  const originals: string[] = [];
  const indexByDigits = new Map<string, number>();

  const redacted = text.replace(
    IC_NUMBER,
    (match, a: string, _sep: string, b: string, c: string) => {
      const digits = `${a}${b}${c}`;
      if (exemptDigits.has(digits) || !isValidMalaysianIcParts(a, b)) {
        return match;
      }

      let index = indexByDigits.get(digits);
      if (index === undefined) {
        originals.push(`${a}-${b}-${c}`);
        index = originals.length;
        indexByDigits.set(digits, index);
      }
      return `[[IC_${index}]]`;
    },
  );

  const restore = (output: string, mode: IcRestoreMode) =>
    output.replace(PLACEHOLDER, (match, n: string) => {
      const original = originals[Number(n) - 1];
      if (!original) return match;
      return mode === 'full' ? original : maskIcNumber(original);
    });

  return { text: redacted, count: originals.length, restore };
}
