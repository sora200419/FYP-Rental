import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { shouldResetKycForIcChange } from '@/lib/kyc-workflow';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, profileUpdateRateLimit } from '@/lib/ratelimit';
import { isValidMalaysianIc, normalizeMalaysianIc } from '@/lib/icRedaction';
import { isValidBankAccountNo, normalizeBankAccountNo } from '@/lib/malaysiaBanks';

// Malaysian IC (MyKad/NRIC) is always 12 digits in the format YYMMDD-PB-NNNC.
// We accept formatted or raw digits, strip hyphens/spaces before storing, and
// validate calendar date + JPN state code via the shared helper.
const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name must be 100 characters or fewer').optional(),
  phone: z.string().trim().max(30, 'Phone number must be 30 characters or fewer').optional().nullable(),
  language: z.enum(['en', 'ms']).optional(),
  bankName: z.string().trim().max(80, 'Bank name must be 80 characters or fewer').optional().nullable(),
  bankAccountHolder: z.string().trim().max(120, 'Account holder name must be 120 characters or fewer').optional().nullable(),
  bankAccountNo: z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (!val || val.trim() === '') return null;
      return normalizeBankAccountNo(val);
    })
    .refine(
      (val) => val === null || isValidBankAccountNo(val),
      'Enter a valid bank account number (6–25 digits, spaces or hyphens allowed).',
    ),
  icNumber: z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (!val || val.trim() === '') return null;
      return normalizeMalaysianIc(val);
    })
    .refine(
      (val) => val === null || isValidMalaysianIc(val),
      'Enter a valid 12-digit Malaysian IC number (e.g. 901231-14-5678)',
    ),
});

// GET /api/profile
export async function GET() {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      icNumber: true,
      language: true,
      role: true,
      bankName: true,
      bankAccountNo: true,
      bankAccountHolder: true,
      duitNowQrUrl: true,
      createdAt: true,
    },
  });

  if (!user)
    return NextResponse.json({ error: 'User not found' }, { status: 404 });

  const { duitNowQrUrl, ...rest } = user;
  return NextResponse.json({
    user: {
      ...rest,
      hasDuitNowQr: Boolean(duitNowQrUrl),
    },
  });
}

// PATCH /api/profile
export async function PATCH(request: NextRequest) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    profileUpdateRateLimit,
    session.user.id,
    'Too many profile updates. Please wait a few minutes and try again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const body = rawBody as Record<string, unknown>;

  try {
    const icExplicitlySent = 'icNumber' in body;
    const phoneExplicitlySent = 'phone' in body;
    const bankNameSent = 'bankName' in body;
    const bankAccountNoSent = 'bankAccountNo' in body;
    const bankAccountHolderSent = 'bankAccountHolder' in body;
    const anyBankFieldSent = bankNameSent || bankAccountNoSent || bankAccountHolderSent;

    if (anyBankFieldSent && session.user.role !== 'LANDLORD') {
      return NextResponse.json(
        { error: 'Only landlord accounts can configure payout bank details.' },
        { status: 403 },
      );
    }

    const data = profileSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (phoneExplicitlySent) updateData.phone = data.phone ?? null;
    if (data.language !== undefined) updateData.language = data.language;
    if (bankNameSent) updateData.bankName = data.bankName ? data.bankName : null;
    if (bankAccountNoSent) updateData.bankAccountNo = data.bankAccountNo ?? null;
    if (bankAccountHolderSent) {
      updateData.bankAccountHolder = data.bankAccountHolder ? data.bankAccountHolder : null;
    }

    let shouldRejectExistingKyc = false;
    if (icExplicitlySent) {
      const current = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          role: true,
          icNumber: true,
          isVerified: true,
          kycSubmission: { select: { id: true, status: true } },
        },
      });
      if (!current) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }

      if (data.icNumber !== current.icNumber) {
        if (current.role === 'ADMIN') {
          return NextResponse.json(
            { error: 'Admin accounts cannot change IC number here.' },
            { status: 403 },
          );
        }
        if (data.icNumber === null) {
          return NextResponse.json(
            { error: 'IC number cannot be cleared.' },
            { status: 400 },
          );
        }
        const canEditIc =
          current.icNumber === null ||
          current.kycSubmission?.status === 'REJECTED';
        if (!canEditIc) {
          return NextResponse.json(
            {
              error:
                'Your IC number is locked. It can only be edited if your KYC verification was rejected.',
            },
            { status: 403 },
          );
        }

        updateData.icNumber = data.icNumber;
        updateData.isVerified = false;
        if (
          shouldResetKycForIcChange({
            previousIcNumber: current.icNumber ?? null,
            nextIcNumber: data.icNumber,
            hasKycSubmission: !!current.kycSubmission,
          })
        ) {
          shouldRejectExistingKyc = true;
          updateData.kycRejectedReason =
            'IC number changed. Please resubmit identity verification.';
        }
      }
    }

    if (Object.keys(updateData).length === 0)
      return NextResponse.json(
        { error: 'No fields to update' },
        { status: 400 },
      );

    const [updated] = await prisma.$transaction([
      prisma.user.update({
        where: { id: session.user.id },
        data: updateData,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          icNumber: true,
          language: true,
          role: true,
          bankName: true,
          bankAccountNo: true,
          bankAccountHolder: true,
          duitNowQrUrl: true,
        },
      }),
      ...(shouldRejectExistingKyc
        ? [
            prisma.kycSubmission.updateMany({
              where: { userId: session.user.id, status: 'REJECTED' },
              data: {
                status: 'REJECTED',
                rejectedReason:
                  'IC number changed. Please resubmit identity verification.',
                reviewedById: null,
                reviewedAt: null,
              },
            }),
          ]
        : []),
    ]);

    const { duitNowQrUrl, ...rest } = updated;
    return NextResponse.json(
      {
        message: 'Profile updated successfully.',
        user: {
          ...rest,
          hasDuitNowQr: Boolean(duitNowQrUrl),
        },
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { error: error.issues[0].message },
        { status: 400 },
      );
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2002'
    ) {
      return NextResponse.json(
        { error: 'This IC number is already registered to another account.' },
        { status: 409 },
      );
    }
    console.error('Profile update error:', error);
    return NextResponse.json(
      { error: 'Failed to update profile.' },
      { status: 500 },
    );
  }
}
