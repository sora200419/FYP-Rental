// Server-only: @react-pdf/renderer components are not React DOM — never import from 'use client' files.
import ReactPDF, { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';

void ReactPDF;

const NAVY_CARD = '#1C2740';
const GOLD = '#C49A3C';
const GOLD_LIGHT = '#E8B84B';
const TEXT_DARK = '#111827';
const TEXT_MUTED = '#4b5563';
const BORDER = '#d1d5db';

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 8.5,
    lineHeight: 1.45,
    color: TEXT_DARK,
    paddingBottom: 50,
    backgroundColor: '#FFFFFF',
  },
  header: {
    backgroundColor: NAVY_CARD,
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 36,
    borderBottomWidth: 3,
    borderBottomColor: GOLD,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  brandTitle: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 15,
    color: GOLD_LIGHT,
    letterSpacing: 0.5,
  },
  brandSubtitle: {
    fontSize: 8,
    color: '#cbd5e1',
    marginTop: 2,
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  refLabel: {
    fontSize: 7,
    color: '#94a3b8',
    textTransform: 'uppercase',
  },
  refValue: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 9.5,
    color: '#FFFFFF',
    marginTop: 1,
  },
  body: {
    paddingHorizontal: 36,
    paddingTop: 18,
  },
  sectionTitle: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 8.5,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: '#8a6b1d',
    borderBottomWidth: 0.75,
    borderBottomColor: GOLD,
    paddingBottom: 3,
    marginTop: 14,
    marginBottom: 7,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  card: {
    flex: 1,
    backgroundColor: '#f8fafc',
    borderWidth: 0.6,
    borderColor: BORDER,
    borderRadius: 4,
    padding: 9,
  },
  cardLabel: {
    fontSize: 7,
    fontFamily: 'Helvetica-Bold',
    color: TEXT_MUTED,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  cardValue: {
    fontSize: 8.5,
    color: TEXT_DARK,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#f1f5f9',
    borderWidth: 0.6,
    borderColor: BORDER,
    paddingVertical: 4,
    paddingHorizontal: 6,
    fontFamily: 'Helvetica-Bold',
    fontSize: 7.5,
  },
  tableRow: {
    flexDirection: 'row',
    borderLeftWidth: 0.6,
    borderRightWidth: 0.6,
    borderBottomWidth: 0.6,
    borderColor: BORDER,
    paddingVertical: 4,
    paddingHorizontal: 6,
    fontSize: 7.5,
  },
  monoSmall: {
    fontFamily: 'Courier',
    fontSize: 6.5,
    color: '#374151',
  },
  noteBox: {
    marginTop: 12,
    padding: 9,
    borderRadius: 4,
    backgroundColor: '#fffbeb',
    borderWidth: 0.6,
    borderColor: '#f59e0b',
    fontSize: 7.5,
    color: '#78350f',
    lineHeight: 1.45,
  },
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 36,
    right: 36,
    borderTopWidth: 0.5,
    borderTopColor: BORDER,
    paddingTop: 5,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  footerText: {
    fontSize: 6.8,
    color: '#6b7280',
  },
});

export interface EvidenceBundleAnchorItem {
  referenceCode: string;
  recordType: string;
  label: string;
  payloadHash: string;
  txHash: string | null;
  status: string;
  blockNumber: number | null;
  blockTimestamp: string | null;
}

export interface EvidenceBundleConditionItem {
  type: string;
  status: string;
  electricityMeterKwh: number | null;
  waterMeterM3: number | null;
  photoCount: number;
  reviewedAt: string | null;
  photos: Array<{
    room: string;
    capturedAt: string | null;
    cameraModel: string | null;
    fileSha256: string | null;
  }>;
}

export interface EvidenceBundlePaymentItem {
  receiptCode: string;
  dueDate: string;
  paidDate: string | null;
  amount: number;
  status: string;
}

export interface EvidenceBundleDeductionItem {
  reason: string;
  amount: number;
  status: string;
  tenantDisputeNote: string | null;
}

export interface EvidenceBundlePDFProps {
  bundleRef: string;
  generatedAt: string;
  verifyPortalUrl: string | null;
  tenancyId: string;
  status: string;
  propertyAddress: string;
  roomLabel: string;
  startDate: string;
  endDate: string;
  monthlyRent: number;
  depositAmount: number;
  landlordName: string;
  landlordMaskedIc: string;
  tenantName: string;
  tenantMaskedIc: string;
  isCorporate: boolean;
  companyName: string | null;
  agreementStatus: string | null;
  agreementSignedAt: string | null;
  agreementContentHash: string | null;
  anchors: EvidenceBundleAnchorItem[];
  meterDeltas: {
    moveInElectric: number | null;
    moveOutElectric: number | null;
    electricDelta: number | null;
    moveInWater: number | null;
    moveOutWater: number | null;
    waterDelta: number | null;
  };
  conditionReports: EvidenceBundleConditionItem[];
  payments: EvidenceBundlePaymentItem[];
  depositSettlement: {
    status: string;
    originalAmount: number;
    refundAmount: number;
    paidAt: string | null;
    paidProofSha256: string | null;
    deductions: EvidenceBundleDeductionItem[];
  } | null;
  manifestSha256: string;
}

function fmtRm(amount: number): string {
  return `RM ${amount.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtMyt(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })} MYT`;
}

function shortHash(value: string | null, len = 18): string {
  if (!value) return '—';
  if (value.length <= len * 2 + 3) return value;
  return `${value.slice(0, len)}...${value.slice(-10)}`;
}

export function EvidenceBundlePDF(props: EvidenceBundlePDFProps) {
  return (
    <Document
      title={`Evidence Bundle ${props.bundleRef}`}
      author="RentalEase Malaysia"
      subject="Malaysian Tenancy Dispute Evidence Dossier (PDPA-redacted)"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.brandTitle}>RentalEase Malaysia</Text>
            <Text style={styles.brandSubtitle}>
              Tenancy Dispute Evidence Dossier · Tamper-Evident On-Chain Index
            </Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.refLabel}>Bundle Reference</Text>
            <Text style={styles.refValue}>{props.bundleRef}</Text>
            <Text style={[styles.brandSubtitle, { marginTop: 4 }]}>
              Generated: {fmtMyt(props.generatedAt)}
            </Text>
          </View>
        </View>

        <View style={styles.body}>
          {/* 1. Tenancy Summary (PDPA-redacted: masked ICs, zero bank account numbers) */}
          <Text style={styles.sectionTitle}>1. Tenancy Summary (PDPA 2010 Redacted)</Text>
          <View style={styles.gridRow}>
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Premises</Text>
              <Text style={styles.cardValue}>{props.propertyAddress}</Text>
              <Text style={[styles.cardValue, { color: TEXT_MUTED, marginTop: 2 }]}>
                Unit / Room: {props.roomLabel} · Status: {props.status}
              </Text>
              <Text style={[styles.cardValue, { color: TEXT_MUTED, marginTop: 2 }]}>
                Term: {props.startDate} to {props.endDate}
              </Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Parties &amp; Terms</Text>
              <Text style={styles.cardValue}>
                Landlord: {props.landlordName} (IC: {props.landlordMaskedIc})
              </Text>
              <Text style={[styles.cardValue, { marginTop: 2 }]}>
                {props.isCorporate && props.companyName
                  ? `Corporate Tenant: ${props.companyName} (Signatory: ${props.tenantName}, IC: ${props.tenantMaskedIc})`
                  : `Tenant: ${props.tenantName} (IC: ${props.tenantMaskedIc})`}
              </Text>
              <Text style={[styles.cardValue, { color: TEXT_MUTED, marginTop: 2 }]}>
                Rent: {fmtRm(props.monthlyRent)} / mo · Deposit: {fmtRm(props.depositAmount)}
              </Text>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardLabel}>Agreement Snapshot</Text>
            <Text style={styles.cardValue}>
              Status: {props.agreementStatus ?? 'Not generated'} · Signed:{' '}
              {fmtMyt(props.agreementSignedAt)}
            </Text>
            <Text style={[styles.monoSmall, { marginTop: 3 }]}>
              SHA-256: {props.agreementContentHash ?? '—'}
            </Text>
          </View>

          {/* 2. On-Chain Proof Index */}
          <Text style={styles.sectionTitle}>2. Ethereum Sepolia On-Chain Proof Index</Text>
          <View style={styles.tableHeader}>
            <Text style={{ width: '24%' }}>Milestone / Ref</Text>
            <Text style={{ width: '13%' }}>Status</Text>
            <Text style={{ width: '31%' }}>SHA-256 Payload Hash</Text>
            <Text style={{ width: '32%' }}>Sepolia Tx / Block</Text>
          </View>
          {props.anchors.length === 0 ? (
            <View style={styles.tableRow}>
              <Text style={{ color: TEXT_MUTED }}>No blockchain anchor records yet.</Text>
            </View>
          ) : (
            props.anchors.map((a) => (
              <View key={`${a.referenceCode}-${a.recordType}`} style={styles.tableRow} wrap={false}>
                <View style={{ width: '24%', paddingRight: 4 }}>
                  <Text style={{ fontFamily: 'Helvetica-Bold' }}>{a.label}</Text>
                  <Text style={{ fontSize: 6.5, color: TEXT_MUTED }}>{a.referenceCode}</Text>
                </View>
                <Text style={{ width: '13%' }}>{a.status}</Text>
                <Text style={[styles.monoSmall, { width: '31%', paddingRight: 4 }]}>
                  {shortHash(a.payloadHash, 14)}
                </Text>
                <View style={{ width: '32%' }}>
                  <Text style={styles.monoSmall}>{shortHash(a.txHash, 12)}</Text>
                  <Text style={{ fontSize: 6.5, color: TEXT_MUTED }}>
                    {a.blockNumber !== null
                      ? `Block #${a.blockNumber.toLocaleString('en-MY')} · ${fmtMyt(a.blockTimestamp)}`
                      : 'Awaiting block confirmation'}
                  </Text>
                </View>
              </View>
            ))
          )}

          {/* 3. Utility Meters & Condition Reports */}
          <Text style={styles.sectionTitle}>3. Condition Reports, Non-GPS EXIF &amp; Utility Meters</Text>
          <View style={[styles.gridRow, { marginBottom: 6 }]}>
            <View style={styles.card}>
              <Text style={styles.cardLabel}>TNB Electricity Meter (kWh)</Text>
              <Text style={styles.cardValue}>
                Move-In: {props.meterDeltas.moveInElectric ?? '—'} · Move-Out:{' '}
                {props.meterDeltas.moveOutElectric ?? '—'} · Delta:{' '}
                {props.meterDeltas.electricDelta !== null
                  ? `${props.meterDeltas.electricDelta.toFixed(2)} kWh`
                  : '—'}
              </Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Water Meter (m³)</Text>
              <Text style={styles.cardValue}>
                Move-In: {props.meterDeltas.moveInWater ?? '—'} · Move-Out:{' '}
                {props.meterDeltas.moveOutWater ?? '—'} · Delta:{' '}
                {props.meterDeltas.waterDelta !== null
                  ? `${props.meterDeltas.waterDelta.toFixed(2)} m³`
                  : '—'}
              </Text>
            </View>
          </View>
          {props.conditionReports.length === 0 ? (
            <Text style={{ color: TEXT_MUTED, fontSize: 7.5 }}>No condition reports filed.</Text>
          ) : (
            props.conditionReports.map((cr, idx) => (
              <View key={`${cr.type}-${idx}`} style={{ marginBottom: 6 }} wrap={false}>
                <View style={styles.tableHeader}>
                  <Text style={{ width: '40%' }}>
                    {cr.type} ({cr.status}) — {cr.photoCount} photo(s)
                  </Text>
                  <Text style={{ width: '30%' }}>
                    Elec: {cr.electricityMeterKwh ?? '—'} kWh · Water: {cr.waterMeterM3 ?? '—'} m³
                  </Text>
                  <Text style={{ width: '30%' }}>Reviewed: {fmtMyt(cr.reviewedAt)}</Text>
                </View>
                {cr.photos.slice(0, 10).map((photo, pIdx) => (
                  <View key={`${idx}-${pIdx}`} style={styles.tableRow}>
                    <Text style={{ width: '24%' }}>{photo.room}</Text>
                    <Text style={{ width: '26%' }}>{fmtMyt(photo.capturedAt)}</Text>
                    <Text style={{ width: '22%' }}>{photo.cameraModel ?? '—'}</Text>
                    <Text style={[styles.monoSmall, { width: '28%' }]}>
                      {shortHash(photo.fileSha256, 10)}
                    </Text>
                  </View>
                ))}
              </View>
            ))
          )}

          {/* 4. Rent Payment Ledger */}
          <Text style={styles.sectionTitle}>4. Rent Payment Ledger &amp; Receipt References</Text>
          <View style={styles.tableHeader}>
            <Text style={{ width: '22%' }}>Receipt Ref</Text>
            <Text style={{ width: '20%' }}>Due Date</Text>
            <Text style={{ width: '22%' }}>Paid Date</Text>
            <Text style={{ width: '18%' }}>Amount</Text>
            <Text style={{ width: '18%' }}>Status</Text>
          </View>
          {props.payments.length === 0 ? (
            <View style={styles.tableRow}>
              <Text style={{ color: TEXT_MUTED }}>No scheduled rent payments recorded.</Text>
            </View>
          ) : (
            props.payments.map((p) => (
              <View key={p.receiptCode} style={styles.tableRow} wrap={false}>
                <Text style={[styles.monoSmall, { width: '22%' }]}>{p.receiptCode}</Text>
                <Text style={{ width: '20%' }}>{p.dueDate}</Text>
                <Text style={{ width: '22%' }}>{fmtMyt(p.paidDate)}</Text>
                <Text style={{ width: '18%' }}>{fmtRm(p.amount)}</Text>
                <Text style={{ width: '18%' }}>{p.status}</Text>
              </View>
            ))
          )}

          {/* 5. Deposit Settlement */}
          <Text style={styles.sectionTitle}>5. Deposit Settlement &amp; Deductions</Text>
          {!props.depositSettlement ? (
            <Text style={{ color: TEXT_MUTED, fontSize: 7.5 }}>
              Deposit settlement has not been initiated.
            </Text>
          ) : (
            <View>
              <View style={styles.card}>
                <Text style={styles.cardValue}>
                  Status: {props.depositSettlement.status} · Original:{' '}
                  {fmtRm(props.depositSettlement.originalAmount)} · Refund:{' '}
                  {fmtRm(props.depositSettlement.refundAmount)} · Paid:{' '}
                  {fmtMyt(props.depositSettlement.paidAt)}
                </Text>
                {props.depositSettlement.paidProofSha256 && (
                  <Text style={[styles.monoSmall, { marginTop: 2 }]}>
                    Refund Proof SHA-256: {props.depositSettlement.paidProofSha256}
                  </Text>
                )}
              </View>
              {props.depositSettlement.deductions.length > 0 && (
                <View style={{ marginTop: 5 }}>
                  <View style={styles.tableHeader}>
                    <Text style={{ width: '40%' }}>Reason</Text>
                    <Text style={{ width: '16%' }}>Amount</Text>
                    <Text style={{ width: '16%' }}>Status</Text>
                    <Text style={{ width: '28%' }}>Tenant Note</Text>
                  </View>
                  {props.depositSettlement.deductions.map((d, idx) => (
                    <View key={idx} style={styles.tableRow} wrap={false}>
                      <Text style={{ width: '40%', paddingRight: 4 }}>{d.reason}</Text>
                      <Text style={{ width: '16%' }}>{fmtRm(d.amount)}</Text>
                      <Text style={{ width: '16%' }}>{d.status}</Text>
                      <Text style={{ width: '28%' }}>{d.tenantDisputeNote ?? '—'}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* 6. Evidence Act & PDPA Attestation */}
          <View style={styles.noteBox} wrap={false}>
            <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 2 }}>
              Evidence Act 1950 (s.90A) &amp; PDPA 2010 Verification Notice
            </Text>
            <Text>
              This dossier compiles computer-generated tenancy records with SHA-256 integrity
              fingerprints anchored on the Ethereum Sepolia public testnet (proof-of-existence
              demonstration). No personal data, MyKad numbers, bank account numbers, or photos are
              written to the blockchain; IC numbers above are masked for PDPA 2010 protection.
            </Text>
            <Text style={[styles.monoSmall, { marginTop: 3 }]}>
              Manifest SHA-256: {props.manifestSha256}
            </Text>
            {props.verifyPortalUrl && (
              <Text style={{ marginTop: 2 }}>
                Independent Public Verification Portal: {props.verifyPortalUrl}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            RentalEase Malaysia · Evidence Bundle {props.bundleRef}
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}
