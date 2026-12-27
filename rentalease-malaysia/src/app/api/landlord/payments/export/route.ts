// GET /api/landlord/payments/export?year=2026&status=ALL
// Exports a formula-injection-safe UTF-8 BOM CSV for landlord annual rental income reporting.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, pdfDownloadRateLimit } from '@/lib/ratelimit';
import { getRentPaymentStatusForTenancyLifecycle } from '@/lib/tenancyLifecycle';
import { buildLandlordPaymentsCsv } from '@/lib/paymentsCsv';
import { malaysiaTodayIso, utcDateOnly } from '@/lib/malaysiaTime';

export const dynamic = 'force-dynamic';

function receiptCodeFor(paymentId: string): string {
  return `RE-RCP-${paymentId.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
}

export async function GET(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    pdfDownloadRateLimit,
    session.user.id,
    'Too many export downloads. Please wait a while before trying again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  const yearRaw = request.nextUrl.searchParams.get('year')?.trim() ?? 'all';
  const statusFilter = (request.nextUrl.searchParams.get('status')?.trim() ?? 'ALL').toUpperCase();

  let dateRange: { gte: Date; lt: Date } | undefined;
  let yearLabel = 'All Years';
  let fileYearSlug = 'all-years';
  if (/^\d{4}$/.test(yearRaw)) {
    const yearNum = Number(yearRaw);
    if (yearNum >= 2000 && yearNum <= 2100) {
      dateRange = {
        gte: new Date(`${yearNum}-01-01T00:00:00.000Z`),
        lt: new Date(`${yearNum + 1}-01-01T00:00:00.000Z`),
      };
      yearLabel = String(yearNum);
      fileYearSlug = String(yearNum);
    }
  }

  const payments = await prisma.rentPayment.findMany({
    where: {
      tenancy: { room: { property: { landlordId: session.user.id } } },
      ...(dateRange ? { dueDate: dateRange } : {}),
    },
    include: {
      tenancy: {
        select: {
          status: true,
          terminatedAt: true,
          monthlyRent: true,
          leasePartyType: true,
          companyName: true,
          tenant: { select: { name: true } },
          room: {
            select: {
              label: true,
              property: { select: { address: true, city: true, state: true } },
            },
          },
        },
      },
    },
    orderBy: { dueDate: 'asc' },
  });

  const rows = payments
    .map((payment) => {
      const effectiveStatus = getRentPaymentStatusForTenancyLifecycle({
        paymentStatus: payment.status,
        dueDate: payment.dueDate,
        tenancyStatus: payment.tenancy.status,
        terminatedAt: payment.tenancy.terminatedAt,
      });

      const property = payment.tenancy.room.property;
      const dueDateIso = utcDateOnly(payment.dueDate);
      const paidDateIso = payment.paidDate ? malaysiaTodayIso(payment.paidDate) : null;
      const tenantName =
        payment.tenancy.leasePartyType === 'CORPORATE' && payment.tenancy.companyName
          ? payment.tenancy.companyName
          : payment.tenancy.tenant.name;

      return {
        taxYear: dueDateIso.slice(0, 4),
        receiptCode: effectiveStatus === 'PAID' ? receiptCodeFor(payment.id) : '',
        dueDateIso,
        paidDateIso,
        propertyAddress: `${property.address}, ${property.city}, ${property.state}`,
        roomLabel: payment.tenancy.room.label,
        tenantName,
        leaseType: payment.tenancy.leasePartyType,
        status: effectiveStatus,
        monthlyRent: Number(payment.amount),
        collectedAmount: effectiveStatus === 'PAID' ? Number(payment.amount) : 0,
      };
    })
    .filter((row) => statusFilter === 'ALL' || row.status === statusFilter);

  const csv = buildLandlordPaymentsCsv(rows, {
    yearLabel,
    generatedAtIso: new Date().toISOString(),
  });

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="rentalease-rental-income-${fileYearSlug}.csv"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
