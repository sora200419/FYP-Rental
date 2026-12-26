// src/app/api/agreement-preferences/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { z } from 'zod';

function isNonEmptyStringArrayJson(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw);
    return (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.every((item) => typeof item === 'string' && item.trim().length > 0)
    );
  } catch {
    return false;
  }
}

const prefsSchema = z
  .object({
    tenancyId: z.string().min(1).max(100),
    // Step 1
    petsPolicy: z.enum(['NONE', 'CATS_ONLY', 'DOGS_ONLY', 'APPROVAL', 'UNRESTRICTED']),
    petsMaxCount: z.number().int().positive().max(20).optional().nullable(),
    petsDeposit: z.number().min(0).max(50000).optional().nullable(),
    smokingPolicy: z.enum(['ANYWHERE', 'BALCONY_ONLY', 'NOT_INDOORS', 'NOT_ANYWHERE']),
    overnightGuests: z.enum(['UNRESTRICTED', 'LIMITED', 'NOTIFICATION', 'NOT_ALLOWED']),
    overnightMaxNights: z.number().int().positive().max(31).optional().nullable(),
    quietHoursPolicy: z.enum(['STANDARD', 'CUSTOM', 'NONE']),
    quietHoursCustom: z.string().trim().max(200).optional().nullable(),
    additionalHouseRules: z.string().trim().max(2000).optional().nullable(),
    // Step 2
    utilityPaymentMethod: z.enum(['DIRECT_TO_PROVIDER', 'REIMBURSE_LANDLORD']),
    utilityDisputeMethod: z.enum(['OVER_TYPICAL', 'SPLIT_50_50', 'LANDLORD_FINAL']),
    internetProvider: z.string().trim().max(120).optional().nullable(),
    internetAccountManager: z.enum(['LANDLORD', 'TENANT', 'SHARED']).optional().nullable(),
    acServicing: z.enum(['LANDLORD_HANDLES_PAYS', 'LANDLORD_HANDLES_TENANT_PAYS', 'TENANT']),
    pestControl: z.enum(['LANDLORD_HANDLES_PAYS', 'LANDLORD_HANDLES_TENANT_PAYS', 'TENANT']),
    // Step 3
    rentDueDay: z.number().int().min(1).max(28),
    gracePeriodDays: z.number().int().min(0).max(60),
    latePenaltyType: z.enum(['NONE', 'FLAT', 'PERCENTAGE', 'PER_DAY']),
    latePenaltyAmount: z.number().min(0).max(10000).optional().nullable(),
    acceptablePaymentMethods: z.string().max(1000),
    rentIncreaseTerms: z.enum(['NO_INCREASE', 'FIXED_PERCENT', 'MUTUAL_AGREEMENT']),
    rentIncreasePercent: z.number().min(0).max(100).optional().nullable(),
    // Step 4
    minorRepairThreshold: z.number().min(0).max(50000),
    minorRepairResponsible: z.enum(['TENANT', 'LANDLORD', 'SPLIT', 'DEPENDS']),
    plumbingResponsible: z.enum(['TENANT', 'LANDLORD', 'SPLIT', 'DEPENDS']),
    electricalResponsible: z.enum(['TENANT', 'LANDLORD', 'SPLIT', 'DEPENDS']),
    applianceResponsible: z.enum(['TENANT', 'LANDLORD', 'SPLIT', 'DEPENDS']),
    structuralResponsible: z.enum(['TENANT', 'LANDLORD', 'SPLIT', 'DEPENDS']),
    urgentResponseTime: z.enum(['24H', '48H', '72H', '7D']),
    // Step 5
    tenantNoticeMonths: z.number().int().min(1).max(12),
    landlordNoticeMonths: z.number().int().min(0).max(12),
    earlyTerminationPenalty: z.enum(['NONE', 'FORFEIT_DEPOSIT', 'MONTHS_RENT', 'PRORATED']),
    earlyTerminationMonths: z.number().int().positive().max(24).optional().nullable(),
    reinstatementLevel: z.enum(['BROOM_CLEAN', 'PROFESSIONAL_CLEANING', 'ORIGINAL_STATE', 'AS_IS']),
    sublettingPolicy: z.enum(['NOT_ALLOWED', 'WITH_CONSENT', 'WITHOUT_CONSENT']),
    // Step 6
    depositRefundDays: z.number().int().positive().max(180),
    deductionCategories: z.string().max(1000),
    disputeResolution: z.enum(['PLATFORM_MESSAGING', 'MEDIATION', 'COURT']),
    utilityDepositHandling: z.enum(['COMBINED', 'SEPARATE', 'NONE']),
    // Progress
    completedSteps: z.number().int().min(0).max(6).default(0),
    isComplete: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (!isNonEmptyStringArrayJson(data.acceptablePaymentMethods)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Select at least one acceptable payment method.',
        path: ['acceptablePaymentMethods'],
      });
    }
    if (!isNonEmptyStringArrayJson(data.deductionCategories)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Select at least one deposit deduction category.',
        path: ['deductionCategories'],
      });
    }
  });

// GET /api/agreement-preferences?tenancyId=xxx
export async function GET(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const tenancyId = request.nextUrl.searchParams.get('tenancyId');
  if (!tenancyId) return NextResponse.json({ error: 'tenancyId required' }, { status: 400 });

  const tenancy = await prisma.tenancy.findFirst({
    where: { id: tenancyId, room: { property: { landlordId: session.user.id } } },
    select: { id: true },
  });
  if (!tenancy) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const prefs = await prisma.agreementPreferences.findUnique({
    where: { tenancyId },
  });

  if (!prefs) return NextResponse.json({ error: 'No preferences yet' }, { status: 404 });
  return NextResponse.json({ preferences: prefs });
}

// POST /api/agreement-preferences — upsert full preferences
export async function POST(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    const data = prefsSchema.parse(body);

    const tenancy = await prisma.tenancy.findFirst({
      where: { id: data.tenancyId, room: { property: { landlordId: session.user.id } } },
      select: { id: true, status: true, agreement: { select: { status: true } } },
    });
    if (!tenancy) return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
    if (tenancy.status === 'INVITED')
      return NextResponse.json(
        { error: 'Preferences can only be saved after the tenant accepts the invitation.' },
        { status: 409 },
      );
    if (tenancy.status === 'EXPIRED' || tenancy.status === 'TERMINATED')
      return NextResponse.json(
        { error: 'Cannot modify preferences for a completed tenancy' },
        { status: 409 },
      );
    if (
      tenancy.agreement?.status === 'FINALIZED' ||
      tenancy.agreement?.status === 'SIGNED' ||
      tenancy.agreement?.status === 'PENDING_SIGNATURE_PROOF'
    )
      return NextResponse.json(
        { error: 'The agreement is finalized or signed — its preferences can no longer be changed.' },
        { status: 409 },
      );

    const prefs = await prisma.agreementPreferences.upsert({
      where: { tenancyId: data.tenancyId },
      create: {
        tenancyId: data.tenancyId,
        petsPolicy: data.petsPolicy,
        petsMaxCount: data.petsMaxCount ?? null,
        petsDeposit: data.petsDeposit ?? null,
        smokingPolicy: data.smokingPolicy,
        overnightGuests: data.overnightGuests,
        overnightMaxNights: data.overnightMaxNights ?? null,
        quietHoursPolicy: data.quietHoursPolicy,
        quietHoursCustom: data.quietHoursCustom ?? null,
        additionalHouseRules: data.additionalHouseRules ?? null,
        utilityPaymentMethod: data.utilityPaymentMethod,
        utilityDisputeMethod: data.utilityDisputeMethod,
        internetProvider: data.internetProvider ?? null,
        internetAccountManager: data.internetAccountManager ?? null,
        acServicing: data.acServicing,
        pestControl: data.pestControl,
        rentDueDay: data.rentDueDay,
        gracePeriodDays: data.gracePeriodDays,
        latePenaltyType: data.latePenaltyType,
        latePenaltyAmount: data.latePenaltyAmount ?? null,
        acceptablePaymentMethods: data.acceptablePaymentMethods,
        rentIncreaseTerms: data.rentIncreaseTerms,
        rentIncreasePercent: data.rentIncreasePercent ?? null,
        minorRepairThreshold: data.minorRepairThreshold,
        minorRepairResponsible: data.minorRepairResponsible,
        plumbingResponsible: data.plumbingResponsible,
        electricalResponsible: data.electricalResponsible,
        applianceResponsible: data.applianceResponsible,
        structuralResponsible: data.structuralResponsible,
        urgentResponseTime: data.urgentResponseTime,
        tenantNoticeMonths: data.tenantNoticeMonths,
        landlordNoticeMonths: data.landlordNoticeMonths,
        earlyTerminationPenalty: data.earlyTerminationPenalty,
        earlyTerminationMonths: data.earlyTerminationMonths ?? null,
        reinstatementLevel: data.reinstatementLevel,
        sublettingPolicy: data.sublettingPolicy,
        depositRefundDays: data.depositRefundDays,
        deductionCategories: data.deductionCategories,
        disputeResolution: data.disputeResolution,
        utilityDepositHandling: data.utilityDepositHandling,
        completedSteps: data.completedSteps,
        isComplete: data.isComplete,
      },
      update: {
        petsPolicy: data.petsPolicy,
        petsMaxCount: data.petsMaxCount ?? null,
        petsDeposit: data.petsDeposit ?? null,
        smokingPolicy: data.smokingPolicy,
        overnightGuests: data.overnightGuests,
        overnightMaxNights: data.overnightMaxNights ?? null,
        quietHoursPolicy: data.quietHoursPolicy,
        quietHoursCustom: data.quietHoursCustom ?? null,
        additionalHouseRules: data.additionalHouseRules ?? null,
        utilityPaymentMethod: data.utilityPaymentMethod,
        utilityDisputeMethod: data.utilityDisputeMethod,
        internetProvider: data.internetProvider ?? null,
        internetAccountManager: data.internetAccountManager ?? null,
        acServicing: data.acServicing,
        pestControl: data.pestControl,
        rentDueDay: data.rentDueDay,
        gracePeriodDays: data.gracePeriodDays,
        latePenaltyType: data.latePenaltyType,
        latePenaltyAmount: data.latePenaltyAmount ?? null,
        acceptablePaymentMethods: data.acceptablePaymentMethods,
        rentIncreaseTerms: data.rentIncreaseTerms,
        rentIncreasePercent: data.rentIncreasePercent ?? null,
        minorRepairThreshold: data.minorRepairThreshold,
        minorRepairResponsible: data.minorRepairResponsible,
        plumbingResponsible: data.plumbingResponsible,
        electricalResponsible: data.electricalResponsible,
        applianceResponsible: data.applianceResponsible,
        structuralResponsible: data.structuralResponsible,
        urgentResponseTime: data.urgentResponseTime,
        tenantNoticeMonths: data.tenantNoticeMonths,
        landlordNoticeMonths: data.landlordNoticeMonths,
        earlyTerminationPenalty: data.earlyTerminationPenalty,
        earlyTerminationMonths: data.earlyTerminationMonths ?? null,
        reinstatementLevel: data.reinstatementLevel,
        sublettingPolicy: data.sublettingPolicy,
        depositRefundDays: data.depositRefundDays,
        deductionCategories: data.deductionCategories,
        disputeResolution: data.disputeResolution,
        utilityDepositHandling: data.utilityDepositHandling,
        completedSteps: data.completedSteps,
        isComplete: data.isComplete,
      },
    });

    return NextResponse.json({ preferences: prefs }, { status: 200 });
  } catch (error) {
    if (error instanceof z.ZodError)
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    console.error('Agreement preferences error:', error);
    return NextResponse.json({ error: 'Failed to save preferences' }, { status: 500 });
  }
}
