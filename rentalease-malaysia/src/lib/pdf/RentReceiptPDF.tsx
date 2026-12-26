// Server-only: @react-pdf/renderer components are not React DOM — never import from 'use client' files.
import ReactPDF, { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';

void ReactPDF;

const NAVY = '#0f172a';
const NAVY_CARD = '#1C2740';
const GOLD = '#C49A3C';
const GOLD_LIGHT = '#E8B84B';
const TEXT_DARK = '#111827';
const TEXT_MUTED = '#4b5563';
const BORDER = '#e5e7eb';

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 9.5,
    lineHeight: 1.5,
    color: TEXT_DARK,
    paddingBottom: 56,
    backgroundColor: '#FFFFFF',
  },
  header: {
    backgroundColor: NAVY_CARD,
    paddingTop: 28,
    paddingBottom: 24,
    paddingHorizontal: 40,
    borderBottomWidth: 3,
    borderBottomColor: GOLD,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  brandTitle: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 16,
    color: GOLD_LIGHT,
    letterSpacing: 0.6,
  },
  brandSubtitle: {
    fontSize: 8.5,
    color: '#cbd5e1',
    marginTop: 3,
    letterSpacing: 0.4,
  },
  receiptTagWrap: {
    alignItems: 'flex-end',
  },
  paidBadge: {
    backgroundColor: '#14532d',
    borderWidth: 1,
    borderColor: '#4ade80',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 6,
  },
  paidBadgeText: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 8,
    color: '#86efac',
    letterSpacing: 1.1,
  },
  receiptCodeLabel: {
    fontSize: 7.5,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  receiptCodeValue: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 10.5,
    color: '#FFFFFF',
    marginTop: 1,
  },
  body: {
    paddingHorizontal: 40,
    paddingTop: 24,
  },
  sectionTitle: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 8,
    textTransform: 'uppercase',
    letterSpacing: 1,
    color: '#8a6b1d',
    marginBottom: 8,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 18,
  },
  card: {
    flex: 1,
    backgroundColor: '#f8fafc',
    borderWidth: 0.75,
    borderColor: BORDER,
    borderRadius: 6,
    padding: 12,
  },
  fieldRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
    gap: 8,
  },
  fieldLabel: {
    fontSize: 8.5,
    color: TEXT_MUTED,
  },
  fieldValue: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 8.5,
    color: TEXT_DARK,
    textAlign: 'right',
    maxWidth: 165,
  },
  partyName: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 10,
    color: NAVY,
    marginBottom: 2,
  },
  partyMeta: {
    fontSize: 8.5,
    color: TEXT_MUTED,
    lineHeight: 1.4,
  },
  table: {
    borderWidth: 0.75,
    borderColor: BORDER,
    borderRadius: 6,
    overflow: 'hidden',
    marginBottom: 18,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: NAVY,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  tableHeaderText: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 8,
    color: GOLD_LIGHT,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 0.75,
    borderBottomColor: BORDER,
  },
  tableTotalRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#fdf8ec',
  },
  colDesc: {
    flex: 2.2,
  },
  colPeriod: {
    flex: 1.2,
  },
  colAmount: {
    flex: 1,
    textAlign: 'right',
  },
  cellText: {
    fontSize: 9,
    color: TEXT_DARK,
  },
  cellMuted: {
    fontSize: 8,
    color: TEXT_MUTED,
    marginTop: 2,
  },
  totalLabel: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 9.5,
    color: NAVY,
  },
  totalValue: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 11,
    color: '#7a5910',
    textAlign: 'right',
  },
  auditBox: {
    borderLeftWidth: 3,
    borderLeftColor: GOLD,
    backgroundColor: '#f8fafc',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 6,
  },
  auditText: {
    fontSize: 8,
    color: TEXT_MUTED,
    lineHeight: 1.45,
  },
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 40,
    right: 40,
    borderTopWidth: 0.75,
    borderTopColor: BORDER,
    paddingTop: 8,
  },
  footerText: {
    fontSize: 7.5,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 1.4,
  },
});

export interface RentReceiptPDFProps {
  receiptCode: string;
  paymentId: string;
  issuedAt: Date;
  paidDate: Date | null;
  dueDate: Date;
  amount: number;
  propertyAddress: string;
  propertyCity: string;
  propertyState: string;
  roomLabel: string;
  landlordName: string;
  landlordEmail: string;
  tenantName: string;
  tenantEmail: string;
  isCorporate?: boolean;
  companyName?: string | null;
  companyRegistrationNo?: string | null;
  proofRefId?: string | null;
}

function formatDateMY(date: Date | null): string {
  if (!date) return '—';
  return new Date(date).toLocaleDateString('en-MY', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kuala_Lumpur',
  });
}

function formatPeriodMY(date: Date): string {
  return new Date(date).toLocaleDateString('en-MY', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kuala_Lumpur',
  });
}

function formatRM(amount: number): string {
  return `RM ${amount.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function RentReceiptPDF({
  receiptCode,
  paymentId,
  issuedAt,
  paidDate,
  dueDate,
  amount,
  propertyAddress,
  propertyCity,
  propertyState,
  roomLabel,
  landlordName,
  landlordEmail,
  tenantName,
  tenantEmail,
  isCorporate = false,
  companyName,
  companyRegistrationNo,
  proofRefId,
}: RentReceiptPDFProps) {
  const billToName = isCorporate && companyName ? companyName : tenantName;

  return (
    <Document
      title={`Rent Receipt ${receiptCode}`}
      author="RentalEase Malaysia"
      subject="Official Monthly Rent Payment Receipt"
      creator="RentalEase Malaysia"
    >
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.brandTitle}>RENTALEASE MALAYSIA</Text>
            <Text style={styles.brandSubtitle}>
              Official Rent Payment Receipt
            </Text>
          </View>
          <View style={styles.receiptTagWrap}>
            <View style={styles.paidBadge}>
              <Text style={styles.paidBadgeText}>PAID</Text>
            </View>
            <Text style={styles.receiptCodeLabel}>Receipt No.</Text>
            <Text style={styles.receiptCodeValue}>{receiptCode}</Text>
          </View>
        </View>

        {/* Body */}
        <View style={styles.body}>
          {/* Receipt & Property details */}
          <View style={styles.gridRow}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Receipt Details</Text>
              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>Receipt No.</Text>
                <Text style={styles.fieldValue}>{receiptCode}</Text>
              </View>
              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>Due Date</Text>
                <Text style={styles.fieldValue}>{formatDateMY(dueDate)}</Text>
              </View>
              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>Confirmed Paid</Text>
                <Text style={styles.fieldValue}>{formatDateMY(paidDate)}</Text>
              </View>
              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>Generated On</Text>
                <Text style={styles.fieldValue}>{formatDateMY(issuedAt)}</Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Property</Text>
              <Text style={styles.partyName}>{propertyAddress}</Text>
              <Text style={styles.partyMeta}>
                {propertyCity}, {propertyState}
              </Text>
              <Text style={[styles.partyMeta, { marginTop: 4 }]}>
                Unit / Room: {roomLabel}
              </Text>
            </View>
          </View>

          {/* Landlord & Tenant */}
          <View style={styles.gridRow}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Received By (Landlord)</Text>
              <Text style={styles.partyName}>{landlordName}</Text>
              <Text style={styles.partyMeta}>{landlordEmail}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Received From (Tenant)</Text>
              <Text style={styles.partyName}>{billToName}</Text>
              {isCorporate && companyRegistrationNo ? (
                <Text style={styles.partyMeta}>SSM: {companyRegistrationNo}</Text>
              ) : null}
              {isCorporate && companyName ? (
                <Text style={styles.partyMeta}>Attn: {tenantName}</Text>
              ) : null}
              <Text style={styles.partyMeta}>{tenantEmail}</Text>
            </View>
          </View>

          {/* Payment breakdown */}
          <Text style={styles.sectionTitle}>Payment Breakdown</Text>
          <View style={styles.table}>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, styles.colDesc]}>Description</Text>
              <Text style={[styles.tableHeaderText, styles.colPeriod]}>Rental Period</Text>
              <Text style={[styles.tableHeaderText, styles.colAmount]}>Amount (MYR)</Text>
            </View>

            <View style={styles.tableRow}>
              <View style={styles.colDesc}>
                <Text style={styles.cellText}>Monthly Residential Rent</Text>
                <Text style={styles.cellMuted}>
                  {propertyAddress} — {roomLabel}
                </Text>
              </View>
              <Text style={[styles.cellText, styles.colPeriod]}>
                {formatPeriodMY(dueDate)}
              </Text>
              <Text style={[styles.cellText, styles.colAmount]}>
                {formatRM(amount)}
              </Text>
            </View>

            <View style={styles.tableTotalRow}>
              <Text style={[styles.totalLabel, styles.colDesc]}>Total Paid</Text>
              <Text style={[styles.cellMuted, styles.colPeriod]}>Confirmed</Text>
              <Text style={[styles.totalValue, styles.colAmount]}>
                {formatRM(amount)}
              </Text>
            </View>
          </View>

          {/* Reference audit box */}
          <View style={styles.auditBox}>
            <Text style={[styles.sectionTitle, { marginBottom: 4 }]}>
              Payment Verification Record
            </Text>
            <Text style={styles.auditText}>Payment Reference ID: {paymentId}</Text>
            {proofRefId ? (
              <Text style={styles.auditText}>
                Transfer Proof Record ID: {proofRefId}
              </Text>
            ) : null}
            <Text style={[styles.auditText, { marginTop: 4 }]}>
              This receipt confirms that the landlord verified receipt of the monthly rent payment listed above on the RentalEase Malaysia platform.
            </Text>
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Computer-generated receipt issued via RentalEase Malaysia · No physical signature required.
          </Text>
          <Text style={styles.footerText}>
            Keep this document for tenancy record-keeping. For stamp duty or tax advice, consult LHDN Malaysia or a qualified adviser.
          </Text>
        </View>
      </Page>
    </Document>
  );
}
