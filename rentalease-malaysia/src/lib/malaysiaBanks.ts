// Malaysian banks and DuitNow-capable e-wallets for landlord payout instructions.
export const MALAYSIAN_BANKS = [
  'Maybank',
  'CIMB Bank',
  'Public Bank',
  'RHB Bank',
  'Hong Leong Bank',
  'AmBank',
  'UOB Malaysia',
  'Bank Islam',
  'Bank Rakyat',
  'BSN',
  'Affin Bank',
  'Alliance Bank',
  'OCBC Bank',
  'HSBC Malaysia',
  'Standard Chartered',
  'GXBank',
  "Touch 'n Go eWallet",
  'Boost Bank',
  'AEON Bank',
] as const;

export function normalizeBankAccountNo(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

export function isValidBankAccountNo(input: string): boolean {
  const normalized = normalizeBankAccountNo(input);
  if (normalized.length < 6 || normalized.length > 25) return false;
  if (!/^[0-9][0-9\s-]*[0-9]$/.test(normalized)) return false;
  const digits = normalized.replace(/[^0-9]/g, '');
  return digits.length >= 6;
}
