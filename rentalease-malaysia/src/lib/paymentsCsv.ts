// Pure CSV generator for landlord annual rental income reports (LHDN Form B/BE support).
// Protects against Excel / Google Sheets formula injection.

export interface LandlordPaymentCsvRow {
  taxYear: string;
  receiptCode: string;
  dueDateIso: string;
  paidDateIso: string | null;
  propertyAddress: string;
  roomLabel: string;
  tenantName: string;
  leaseType: string;
  status: string;
  monthlyRent: number;
  collectedAmount: number;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  let text = String(value);
  // Neutralize spreadsheet formula injection for untrusted strings
  if (FORMULA_PREFIX_RE.test(text)) {
    text = `'${text}`;
  }

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function roundMoney(value: number): string {
  return value.toFixed(2);
}

export function buildLandlordPaymentsCsv(
  rows: readonly LandlordPaymentCsvRow[],
  options: { yearLabel: string; generatedAtIso: string },
): string {
  const header = [
    'Tax Year',
    'Receipt Code',
    'Due Date (MYT)',
    'Paid Date (MYT)',
    'Property Address',
    'Room',
    'Tenant Name',
    'Lease Type',
    'Status',
    'Monthly Rent (RM)',
    'Collected Amount (RM)',
  ];

  const lines: string[] = [header.map(escapeCsvCell).join(',')];

  let totalCollected = 0;
  let totalPendingOrOverdue = 0;
  let totalWaived = 0;

  for (const row of rows) {
    if (row.status === 'PAID') {
      totalCollected += row.collectedAmount;
    } else if (row.status === 'WAIVED') {
      totalWaived += row.monthlyRent;
    } else {
      totalPendingOrOverdue += row.monthlyRent;
    }

    lines.push(
      [
        row.taxYear,
        row.receiptCode,
        row.dueDateIso,
        row.paidDateIso ?? '',
        row.propertyAddress,
        row.roomLabel,
        row.tenantName,
        row.leaseType,
        row.status,
        roundMoney(row.monthlyRent),
        roundMoney(row.status === 'PAID' ? row.collectedAmount : 0),
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push(['Summary', `Year: ${options.yearLabel}`, `Generated: ${options.generatedAtIso}`].map(escapeCsvCell).join(','));
  lines.push(['Total Collected (PAID)', '', '', '', '', '', '', '', '', '', roundMoney(totalCollected)].map(escapeCsvCell).join(','));
  lines.push(['Total Pending / Overdue / Under Review', '', '', '', '', '', '', '', '', roundMoney(totalPendingOrOverdue), ''].map(escapeCsvCell).join(','));
  lines.push(['Total Waived', '', '', '', '', '', '', '', '', roundMoney(totalWaived), ''].map(escapeCsvCell).join(','));
  lines.push(['Disclaimer', 'Informational rental income summary only. Verify allowable deductions with LHDN Malaysia (Form B/BE) or a licensed tax agent.'].map(escapeCsvCell).join(','));

  // Prepend UTF-8 BOM for clean Excel opening on Windows/macOS
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
