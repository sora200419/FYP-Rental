// GET /api/deposit-refund/[id] — fetch existing refund by tenancyId (landlord or tenant)
// POST /api/deposit-refund/[id] — landlord creates the initial refund proposal (id = tenancyId)
import { after, NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { syncRoomAvailability } from '@/lib/roomAvailability';
import { createNotification } from '@/lib/notifications';
import { sendDepositSettlementEmail } from '@/lib/email';
import { z } from 'zod';
import { tenantTenancyHref } from '@/lib/tenantLinks';
import { requireActiveSession } from '@/lib/authz';
import { hasCalendarDatePassedInMalaysia } from '@/lib/malaysiaTime';
import { isZeroDeposit } from '@/lib/tenancyLifecycle';
import { isPdfAssetUrl, refundProofFileHref } from '@/lib/privateFiles';
import { Prisma } from '@prisma/client';

// Note: the [id] segment here is the tenancyId. It shares the same dynamic
// segment name as the /deductions and /mark-paid sub-routes (which use refundId)
// because Next.js requires one consistent name per level of the URL tree.

async function verifyAccess(tenancyId: string, userId: string, role: string) {
  return prisma.tenancy.findFirst({
    where: {
      id: tenancyId,
      ...(role === 'LANDLORD'
        ? { room: { property: { landlordId: userId } } }
        : { tenantId: userId }),
    },
    select: { id: true, depositAmount: true, status: true, tenantId: true, depositStatus: true },
  });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: tenancyId } = await params;
  const tenancy = await verifyAccess(tenancyId, session.user.id, session.user.role);
  if (!tenancy) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const refund = await prisma.depositRefund.findUnique({
    where: { tenancyId },
    select: {
      id: true,
      tenancyId: true,
      originalAmount: true,
      refundAmount: true,
      status: true,
      paidProofUrl: true,
      paidAt: true,
      createdAt: true,
      updatedAt: true,
      deductions: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (!refund) return NextResponse.json({ error: 'No deposit refund record yet' }, { status: 404 });
  const { paidProofUrl, ...rest } = refund;
  return NextResponse.json({
    refund: {
      ...rest,
      paidProofUrl: paidProofUrl ? refundProofFileHref(refund.id) : null,
      paidProofIsPdf: isPdfAssetUrl(paidProofUrl),
    },
  });
}

const createSchema = z.object({
  deductions: z
    .array(
      z.object({
        reason: z.string().trim().min(5).max(1000),
        amount: z.number().positive().max(99_999_999.99),
        photoIds: z.array(z.string().min(1)).max(20).default([]),
      }),
    )
    .max(50)
    .default([]),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: tenancyId } = await params;
  const tenancy = await verifyAccess(tenancyId, session.user.id, session.user.role);
  if (!tenancy) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  if (isZeroDeposit(tenancy.depositAmount)) {
    return NextResponse.json(
      { error: 'This tenancy has no security deposit to settle.' },
      { status: 400 },
    );
  }

  // Auto-expire an ACTIVE tenancy only after its final calendar day ends in Malaysia time.
  let effectiveStatus = tenancy.status;
  if (tenancy.status === 'ACTIVE') {
    const tenancyFull = await prisma.tenancy.findUnique({
      where: { id: tenancyId },
      select: { endDate: true },
    });
    if (tenancyFull && hasCalendarDatePassedInMalaysia(tenancyFull.endDate)) {
      await prisma.$transaction(async (tx) => {
        const expired = await tx.tenancy.update({
          where: { id: tenancyId },
          data: { status: 'EXPIRED' },
          select: { roomId: true },
        });
        await syncRoomAvailability(tx, expired.roomId);
      });
      effectiveStatus = 'EXPIRED';
    }
  }

  if (!['EXPIRED', 'TERMINATED'].includes(effectiveStatus)) {
    return NextResponse.json(
      { error: 'Deposit settlement only available after tenancy ends' },
      { status: 409 },
    );
  }

  if (tenancy.depositStatus !== 'PAID') {
    return NextResponse.json(
      {
        error:
          'Deposit has not been confirmed as received. Please verify the deposit payment before initiating settlement.',
      },
      { status: 409 },
    );
  }

  const existing = await prisma.depositRefund.findUnique({ where: { tenancyId } });
  if (existing) {
    return NextResponse.json({ error: 'Deposit refund already created' }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  // Validate all referenced photoIds belong to this tenancy.
  const allPhotoIds = Array.from(
    new Set(parsed.data.deductions.flatMap((d) => d.photoIds)),
  );
  if (allPhotoIds.length > 0) {
    const validPhotos = await prisma.conditionPhoto.findMany({
      where: {
        id: { in: allPhotoIds },
        report: { tenancyId },
      },
      select: { id: true },
    });
    if (validPhotos.length !== allPhotoIds.length) {
      return NextResponse.json(
        { error: 'One or more attached condition photos do not belong to this tenancy.' },
        { status: 400 },
      );
    }
  }

  // Integer sen arithmetic prevents IEEE-754 float drift.
  const originalAmountSen = Math.round(Number(tenancy.depositAmount) * 100);
  const totalDeductionsSen = parsed.data.deductions.reduce(
    (sum, d) => sum + Math.round(d.amount * 100),
    0,
  );
  if (totalDeductionsSen > originalAmountSen) {
    return NextResponse.json(
      { error: 'Total deductions cannot exceed the security deposit amount.' },
      { status: 400 },
    );
  }
  const originalAmount = originalAmountSen / 100;
  const refundAmount = (originalAmountSen - totalDeductionsSen) / 100;

  let refund;
  try {
    refund = await prisma.depositRefund.create({
      data: {
        tenancyId,
        originalAmount,
        refundAmount,
        status: parsed.data.deductions.length === 0 ? 'AGREED' : 'PROPOSED',
        deductions: {
          create: parsed.data.deductions.map((d) => ({
            reason: d.reason,
            amount: Math.round(d.amount * 100) / 100,
            photoIds: JSON.stringify(d.photoIds),
            status: 'PROPOSED',
          })),
        },
      },
      include: { deductions: true },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return NextResponse.json({ error: 'Deposit refund already created' }, { status: 409 });
    }
    throw err;
  }

  const hasDeductions = parsed.data.deductions.length > 0;
  await createNotification(
    tenancy.tenantId,
    'DEPOSIT_DEDUCTION_FILED',
    'Deposit settlement started',
    hasDeductions
      ? 'Your landlord has initiated the deposit settlement. Review the proposed deductions and respond.'
      : 'Your landlord has initiated a full security deposit refund with no deductions.',
    tenantTenancyHref(tenancyId),
  );

  const [tenantUser, tenancyForAddress] = await Promise.all([
    prisma.user.findUnique({
      where: { id: tenancy.tenantId },
      select: { email: true, name: true },
    }),
    prisma.tenancy.findUnique({
      where: { id: tenancyId },
      select: { room: { include: { property: { select: { address: true } } } } },
    }),
  ]);
  if (tenantUser && tenancyForAddress) {
    after(async () => {
      await sendDepositSettlementEmail(
        tenantUser.email,
        tenantUser.name,
        tenancyForAddress.room.property.address,
        tenancyId,
      );
    });
  }

  return NextResponse.json({ refund }, { status: 201 });
}
