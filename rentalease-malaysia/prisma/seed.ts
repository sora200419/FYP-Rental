/**
 * Idempotent development/demo seed script for RentalEase Malaysia.
 * Safe to run repeatedly (`npm run db:seed` or `npx prisma db seed`).
 *
 * Refuses to run in production unless ALLOW_PROD_SEED=true is explicitly set.
 */
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEMO_PASSWORD_RAW = process.env.SEED_DEMO_PASSWORD?.trim() || 'DemoPass1234!';

const ACTIVE_AGREEMENT_TEXT = `RESIDENTIAL TENANCY AGREEMENT (DEMO RECORD)

1. Parties and Property Description
Landlord: Ahmad bin Razak (IC: 850412-14-5671)
Tenant: Siti Nurhaliza binti Osman (IC: 960823-10-5432)
Premises: Unit A-12-03, Residensi Kiara Heights, Jalan Kiara, Mont Kiara, 50480 Kuala Lumpur — Master Room.

2. Tenancy Period
12 months commencing 1 January 2026 and expiring 31 December 2026 (tenancy ≤ 3 years under the National Land Code (Revised 2020) [Act 828]).

3. Monthly Rent and Payment Terms
Monthly rent of RM 1,800.00 payable on or before the 1st day of each month via Maybank or DuitNow QR.

4. Security Deposit and Refund
Security deposit of RM 3,600.00 refundable within 14 days after move-out inspection and settlement of lawful deductions.

5. Statutory Notice
Governed by Malaysian law including the Contracts Act 1950, Specific Relief Act 1950 s.7(2) (no self-help eviction without Court Order), Distress Act 1951, Stamp Act 1949 (Item 49(a) / s.47 30-day MyTax e-Duti Setem deadline / s.52), and PDPA 2010.`;

const PENDING_AGREEMENT_TEXT = `RESIDENTIAL TENANCY AGREEMENT (DEMO DRAFT — FINALIZED)

1. Parties and Property Description
Landlord: Ahmad bin Razak (IC: 850412-14-5671)
Tenant: Tan Wei Ming (IC: 941105-07-5123)
Premises: Unit A-12-03, Residensi Kiara Heights, Jalan Kiara, Mont Kiara, 50480 Kuala Lumpur — Medium Room.

2. Tenancy Period
12 months commencing 1 February 2026 and expiring 31 January 2027.

3. Monthly Rent and Security Deposit
Monthly rent of RM 1,100.00; security deposit of RM 2,200.00.

4. Notice and Remedies
Early termination requires 2 months written notice. Governed by the Contracts Act 1950, Specific Relief Act 1950 s.7(2), Distress Act 1951, Stamp Act 1949 Item 49(a), and PDPA 2010.`;

function sha256Hex(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

async function main() {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_PROD_SEED !== 'true'
  ) {
    throw new Error(
      'Refusing to run demo seed in production. Set ALLOW_PROD_SEED=true only if intentional.',
    );
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD_RAW, 10);

  const seedTimestamp = new Date();

  // 1. Demo Users (Admin, Landlord, 2 Tenants)
  const admin = await prisma.user.upsert({
    where: { email: 'admin@rentalease.demo' },
    create: {
      name: 'RentalEase Demo Admin',
      email: 'admin@rentalease.demo',
      password: passwordHash,
      role: 'ADMIN',
      isVerified: true,
      emailVerifiedAt: seedTimestamp,
      termsAcceptedAt: seedTimestamp,
      privacyAcceptedAt: seedTimestamp,
      language: 'en',
    },
    update: {},
  });

  const landlord = await prisma.user.upsert({
    where: { email: 'ahmad.landlord@rentalease.demo' },
    create: {
      name: 'Ahmad bin Razak',
      email: 'ahmad.landlord@rentalease.demo',
      password: passwordHash,
      role: 'LANDLORD',
      phone: '012-3456789',
      icNumber: '850412145671',
      isVerified: true,
      emailVerifiedAt: seedTimestamp,
      termsAcceptedAt: seedTimestamp,
      privacyAcceptedAt: seedTimestamp,
      language: 'en',
      bankName: 'Maybank',
      bankAccountNo: '1640 1234 5678',
      bankAccountHolder: 'Ahmad bin Razak',
    },
    update: {
      bankName: 'Maybank',
      bankAccountNo: '1640 1234 5678',
      bankAccountHolder: 'Ahmad bin Razak',
    },
  });

  const siti = await prisma.user.upsert({
    where: { email: 'siti.tenant@rentalease.demo' },
    create: {
      name: 'Siti Nurhaliza binti Osman',
      email: 'siti.tenant@rentalease.demo',
      password: passwordHash,
      role: 'TENANT',
      phone: '013-9876543',
      icNumber: '960823105432',
      isVerified: true,
      emailVerifiedAt: seedTimestamp,
      termsAcceptedAt: seedTimestamp,
      privacyAcceptedAt: seedTimestamp,
      language: 'ms',
    },
    update: {},
  });

  const weiMing = await prisma.user.upsert({
    where: { email: 'weiming.tenant@rentalease.demo' },
    create: {
      name: 'Tan Wei Ming',
      email: 'weiming.tenant@rentalease.demo',
      password: passwordHash,
      role: 'TENANT',
      phone: '016-2233445',
      icNumber: '941105075123',
      isVerified: true,
      emailVerifiedAt: seedTimestamp,
      termsAcceptedAt: seedTimestamp,
      privacyAcceptedAt: seedTimestamp,
      language: 'en',
    },
    update: {},
  });

  // 2. Demo Property + 2 Rooms
  const property = await prisma.property.upsert({
    where: { id: 'seed-prop-kl-01' },
    create: {
      id: 'seed-prop-kl-01',
      address: 'Unit A-12-03, Residensi Kiara Heights, Jalan Kiara',
      city: 'Mont Kiara',
      state: 'Kuala Lumpur',
      postcode: '50480',
      type: 'Condominium',
      description: 'High-floor corner condominium near Solaris Mont Kiara with 24-hour security.',
      isVerified: true,
      landlordId: landlord.id,
    },
    update: {},
  });

  const masterRoom = await prisma.room.upsert({
    where: { id: 'seed-room-master-01' },
    create: {
      id: 'seed-room-master-01',
      label: 'Master Room',
      roomType: 'MASTER',
      bathroomType: 'ATTACHED',
      bathrooms: 1,
      rentAmount: 1800,
      sizeSqFt: 280,
      floorLevel: 12,
      furnishing: 'FULLY_FURNISHED',
      maxOccupants: 2,
      wifiIncluded: true,
      waterIncluded: false,
      electricIncluded: false,
      genderPreference: 'ANY',
      isAvailable: false,
      propertyId: property.id,
    },
    update: {},
  });

  const mediumRoom = await prisma.room.upsert({
    where: { id: 'seed-room-medium-02' },
    create: {
      id: 'seed-room-medium-02',
      label: 'Medium Room',
      roomType: 'MEDIUM',
      bathroomType: 'SHARED',
      bathrooms: 1,
      rentAmount: 1100,
      sizeSqFt: 180,
      floorLevel: 12,
      furnishing: 'FULLY_FURNISHED',
      maxOccupants: 1,
      wifiIncluded: true,
      waterIncluded: false,
      electricIncluded: false,
      genderPreference: 'ANY',
      isAvailable: true,
      propertyId: property.id,
    },
    update: {},
  });

  // 3. ACTIVE Tenancy (Siti — Master Room)
  const activeTenancy = await prisma.tenancy.upsert({
    where: { id: 'seed-tenancy-active-01' },
    create: {
      id: 'seed-tenancy-active-01',
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
      monthlyRent: 1800,
      depositAmount: 3600,
      status: 'ACTIVE',
      depositStatus: 'PAID',
      roomId: masterRoom.id,
      tenantId: siti.id,
    },
    update: {},
  });

  await prisma.agreementPreferences.upsert({
    where: { tenancyId: activeTenancy.id },
    create: {
      id: 'seed-pref-active-01',
      tenancyId: activeTenancy.id,
      petsPolicy: 'NONE',
      smokingPolicy: 'NOT_ANYWHERE',
      overnightGuests: 'LIMITED',
      overnightMaxNights: 3,
      quietHoursPolicy: 'STANDARD',
      utilityPaymentMethod: 'REIMBURSE_LANDLORD',
      utilityDisputeMethod: 'SPLIT_50_50',
      internetProvider: 'TIME Fibre',
      internetAccountManager: 'LANDLORD',
      acServicing: 'LANDLORD_HANDLES_TENANT_PAYS',
      pestControl: 'LANDLORD_HANDLES_PAYS',
      rentDueDay: 1,
      gracePeriodDays: 7,
      latePenaltyType: 'NONE',
      acceptablePaymentMethods: JSON.stringify(['BANK_TRANSFER', 'EWALLET']),
      rentIncreaseTerms: 'MUTUAL_AGREEMENT',
      minorRepairThreshold: 200,
      minorRepairResponsible: 'TENANT',
      plumbingResponsible: 'LANDLORD',
      electricalResponsible: 'LANDLORD',
      applianceResponsible: 'SPLIT',
      structuralResponsible: 'LANDLORD',
      urgentResponseTime: '24H',
      tenantNoticeMonths: 2,
      landlordNoticeMonths: 2,
      earlyTerminationPenalty: 'MONTHS_RENT',
      earlyTerminationMonths: 2,
      reinstatementLevel: 'PROFESSIONAL_CLEANING',
      sublettingPolicy: 'NOT_ALLOWED',
      depositRefundDays: 14,
      deductionCategories: JSON.stringify(['UNPAID_RENT', 'UTILITIES', 'DAMAGE', 'CLEANING']),
      disputeResolution: 'MEDIATION',
      utilityDepositHandling: 'COMBINED',
      completedSteps: 6,
      isComplete: true,
    },
    update: {},
  });

  await prisma.agreement.upsert({
    where: { tenancyId: activeTenancy.id },
    create: {
      id: 'seed-agreement-active-01',
      tenancyId: activeTenancy.id,
      rawContent: ACTIVE_AGREEMENT_TEXT,
      plainLanguageSummary:
        '12-month tenancy at Residensi Kiara Heights (Master Room) for RM 1,800/month with RM 3,600 deposit refundable within 14 days after move-out checks.',
      plainLanguageSummaryMs:
        'Penyewaan 12 bulan di Residensi Kiara Heights (Bilik Utama) dengan sewa RM 1,800/bulan dan deposit RM 3,600 yang dipulangkan dalam tempoh 14 hari selepas pemeriksaan keluar.',
      redFlags: JSON.stringify([]),
      redFlagsMs: JSON.stringify([]),
      status: 'SIGNED',
      contentHash: sha256Hex(ACTIVE_AGREEMENT_TEXT),
      signedAt: new Date('2025-12-28T04:15:00.000Z'),
      signedByIp: '127.0.0.1',
      signedAcknowledged: true,
    },
    update: {},
  });

  // 3 monthly rent payments (PAID, UNDER_REVIEW, PENDING)
  const paymentFixtures = [
    {
      dueDate: new Date('2026-01-01T00:00:00.000Z'),
      paidDate: new Date('2026-01-01T03:00:00.000Z'),
      status: 'PAID' as const,
      amount: 1800,
    },
    {
      dueDate: new Date('2026-02-01T00:00:00.000Z'),
      paidDate: null,
      status: 'UNDER_REVIEW' as const,
      amount: 1800,
    },
    {
      dueDate: new Date('2026-03-01T00:00:00.000Z'),
      paidDate: null,
      status: 'PENDING' as const,
      amount: 1800,
    },
  ];

  for (const fixture of paymentFixtures) {
    await prisma.rentPayment.upsert({
      where: {
        tenancyId_dueDate: {
          tenancyId: activeTenancy.id,
          dueDate: fixture.dueDate,
        },
      },
      create: {
        tenancyId: activeTenancy.id,
        dueDate: fixture.dueDate,
        paidDate: fixture.paidDate,
        amount: fixture.amount,
        status: fixture.status,
      },
      update: {},
    });
  }

  // Accepted MOVE_IN condition report with TNB & water meter readings
  await prisma.conditionReport.upsert({
    where: { id: 'seed-report-movein-01' },
    create: {
      id: 'seed-report-movein-01',
      tenancyId: activeTenancy.id,
      type: 'MOVE_IN',
      status: 'ACCEPTED',
      notes: 'Unit handed over freshly painted with 2 access cards and master bedroom keys.',
      electricityMeterKwh: 1420.5,
      waterMeterM3: 312.8,
      meterNotes: 'TNB smart meter located at Level 12 riser room; water meter near balcony ledge.',
      createdById: landlord.id,
      submittedAt: new Date('2026-01-01T02:00:00.000Z'),
      reviewedById: siti.id,
      reviewDecision: 'ACCEPTED',
      reviewedAt: new Date('2026-01-01T05:30:00.000Z'),
      acknowledgedById: siti.id,
      acknowledgedAt: new Date('2026-01-01T05:30:00.000Z'),
    },
    update: {},
  });

  // Demo Stage 1 BlockchainAnchor records (PENDING — awaiting real Sepolia RPC in dev)
  const demoAgreementHash = sha256Hex(ACTIVE_AGREEMENT_TEXT);
  await prisma.blockchainAnchor.upsert({
    where: {
      recordType_entityId: {
        recordType: 'AGREEMENT_TEXT',
        entityId: 'seed-agreement-active-01',
      },
    },
    create: {
      tenancyId: activeTenancy.id,
      recordType: 'AGREEMENT_TEXT',
      entityId: 'seed-agreement-active-01',
      label: 'Digital Tenancy Agreement',
      payloadHash: demoAgreementHash,
      payloadPrefix: 'RentalEase:sha256:',
      network: 'sepolia',
      status: 'PENDING',
    },
    update: {},
  });

  const demoConditionHash = sha256Hex(
    JSON.stringify({
      checklistItems: [],
      counterNote: null,
      electricityMeterKwh: '1420.50',
      id: 'seed-report-movein-01',
      meterNotes: 'TNB smart meter located at Level 12 riser room; water meter near balcony ledge.',
      notes: 'Unit handed over freshly painted with 2 access cards and master bedroom keys.',
      photos: [],
      reviewedAt: '2026-01-01T05:30:00.000Z',
      schema: 'rentalease.condition-report.v1',
      status: 'ACCEPTED',
      tenancyId: activeTenancy.id,
      type: 'MOVE_IN',
      waterMeterM3: '312.80',
    }),
  );
  await prisma.blockchainAnchor.upsert({
    where: {
      recordType_entityId: {
        recordType: 'CONDITION_REPORT',
        entityId: 'seed-report-movein-01',
      },
    },
    create: {
      tenancyId: activeTenancy.id,
      recordType: 'CONDITION_REPORT',
      entityId: 'seed-report-movein-01',
      label: 'Move-In Condition Report Snapshot',
      payloadHash: demoConditionHash,
      payloadPrefix: 'RentalEase:v1:CONDITION_REPORT:sha256:',
      network: 'sepolia',
      status: 'PENDING',
    },
    update: {},
  });

  // Sample messages & notification
  await prisma.message.upsert({
    where: { id: 'seed-msg-01' },
    create: {
      id: 'seed-msg-01',
      tenancyId: activeTenancy.id,
      senderId: landlord.id,
      receiverId: siti.id,
      content: 'Welcome to Residensi Kiara Heights! Your keys and access cards are ready at the guardhouse.',
      read: true,
    },
    update: {},
  });

  await prisma.message.upsert({
    where: { id: 'seed-msg-02' },
    create: {
      id: 'seed-msg-02',
      tenancyId: activeTenancy.id,
      senderId: siti.id,
      receiverId: landlord.id,
      content: 'Thank you Encik Ahmad! I have reviewed the move-in report and meter readings.',
      read: false,
    },
    update: {},
  });

  await prisma.notification.upsert({
    where: { id: 'seed-notif-01' },
    create: {
      id: 'seed-notif-01',
      userId: landlord.id,
      type: 'PAYMENT_PROOF_UPLOADED',
      title: 'Demo rent payment under review',
      body: 'Siti Nurhaliza uploaded a transfer slip for February 2026 rent.',
      link: '/dashboard/landlord/payments',
    },
    update: {},
  });

  // 4. PENDING Tenancy (Wei Ming — Medium Room) with FINALIZED agreement & 1 sample red flag
  const pendingTenancy = await prisma.tenancy.upsert({
    where: { id: 'seed-tenancy-pending-02' },
    create: {
      id: 'seed-tenancy-pending-02',
      startDate: new Date('2026-02-01T00:00:00.000Z'),
      endDate: new Date('2027-01-31T00:00:00.000Z'),
      monthlyRent: 1100,
      depositAmount: 2200,
      status: 'PENDING',
      depositStatus: 'PENDING',
      roomId: mediumRoom.id,
      tenantId: weiMing.id,
    },
    update: {},
  });

  const sampleRedFlagsEn = [
    {
      severity: 'MEDIUM',
      clause: 'Clause 4 — Notice and Remedies',
      issue: 'The agreement mentions 2 months written notice for early termination without specifying whether rent is pro-rated if the room is re-let sooner.',
      recommendation: 'Clarify in writing whether early termination penalties are waived or pro-rated once a replacement tenant moves in.',
    },
  ];
  const sampleRedFlagsMs = [
    {
      severity: 'MEDIUM',
      clause: 'Fasal 4 — Notis dan Remedi',
      issue: 'Perjanjian menyatakan notis bertulis 2 bulan bagi penamatan awal tanpa memperincikan sama ada sewa diprorata sekiranya bilik disewakan semula lebih awal.',
      recommendation: 'Perjelaskan secara bertulis sama ada penalti penamatan awal dikecualikan atau diprorata apabila penyewa gantian masuk.',
    },
  ];

  await prisma.agreement.upsert({
    where: { tenancyId: pendingTenancy.id },
    create: {
      id: 'seed-agreement-pending-02',
      tenancyId: pendingTenancy.id,
      rawContent: PENDING_AGREEMENT_TEXT,
      plainLanguageSummary:
        '12-month tenancy at Residensi Kiara Heights (Medium Room) for RM 1,100/month. Ready for tenant review and signing.',
      plainLanguageSummaryMs:
        'Penyewaan 12 bulan di Residensi Kiara Heights (Bilik Sederhana) dengan sewa RM 1,100/bulan. Sedia untuk semakan dan tandatangan penyewa.',
      redFlags: JSON.stringify(sampleRedFlagsEn),
      redFlagsMs: JSON.stringify(sampleRedFlagsMs),
      status: 'FINALIZED',
    },
    update: {},
  });

  console.log(
    `[seed] Complete — admin: ${admin.email}, landlord: ${landlord.email}, tenants: ${siti.email}, ${weiMing.email}`,
  );
  console.log('[seed] Demo password comes from SEED_DEMO_PASSWORD (or default DemoPass1234!).');
}

void main()
  .catch((error: unknown) => {
    console.error('[seed] Failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
