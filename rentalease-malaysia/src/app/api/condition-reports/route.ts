// src/app/api/condition-reports/route.ts
import { NextResponse } from 'next/server';
import type { ReportType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { canCreateMoveInConditionReport } from '@/lib/tenancyLifecycle';
import { requireActiveSession } from '@/lib/authz';
import { parseMeterReadingInput } from '@/lib/meterReadings';
import { conditionPhotoFileHref } from '@/lib/privateFiles';

export async function GET(request: Request) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { searchParams } = new URL(request.url);
  const tenancyId = searchParams.get('tenancyId');

  if (!tenancyId) {
    return NextResponse.json(
      { error: 'tenancyId is required' },
      { status: 400 },
    );
  }

  const tenancy = await prisma.tenancy.findUnique({
    where: { id: tenancyId },
    include: {
      room: { include: { property: { select: { landlordId: true } } } },
      corporateOccupants: {
        where: { linkedUserId: session.user.id, status: 'LINKED' },
        select: { id: true },
      },
    },
  });

  if (!tenancy) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  const isLandlord = tenancy.room.property.landlordId === session.user.id;
  const isTenant = tenancy.tenantId === session.user.id;
  const isSignatory = tenancy.authorizedSignatoryUserId === session.user.id;
  const isCorporateOccupant =
    tenancy.leasePartyType === 'CORPORATE' && tenancy.corporateOccupants.length > 0;

  if (!isLandlord && !isTenant && !isSignatory && !isCorporateOccupant) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }

  const reports = await prisma.conditionReport.findMany({
    where: {
      tenancyId,
      OR: [{ status: { not: 'DRAFT' } }, { createdById: session.user.id }],
    },
    include: {
      createdBy: { select: { id: true, name: true, role: true } },
      acknowledgedBy: { select: { id: true, name: true } },
      reviewedBy: { select: { id: true, name: true } },
      photos: { orderBy: { createdAt: 'asc' } },
      checklistItems: { orderBy: { area: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const proxiedReports = reports.map((report) => ({
    ...report,
    photos: report.photos.map((photo) => ({
      ...photo,
      imageUrl: conditionPhotoFileHref(photo.id),
    })),
  }));

  return NextResponse.json(proxiedReports);
}

export async function POST(request: Request) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  let body: {
    tenancyId?: string;
    type?: string;
    notes?: string | null;
    electricityMeterKwh?: number | string | null;
    waterMeterM3?: number | string | null;
    meterNotes?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { tenancyId, type, notes, electricityMeterKwh, waterMeterM3, meterNotes } = body;

  if (!tenancyId || !type || typeof tenancyId !== 'string' || typeof type !== 'string') {
    return NextResponse.json(
      { error: 'tenancyId and type are required' },
      { status: 400 },
    );
  }

  if (!['MOVE_IN', 'MOVE_OUT', 'INSPECTION'].includes(type)) {
    return NextResponse.json({ error: 'Invalid report type' }, { status: 400 });
  }
  const reportType = type as ReportType;

  let sanitizedNotes: string | null = null;
  if (notes !== undefined && notes !== null) {
    if (typeof notes !== 'string') {
      return NextResponse.json({ error: 'Notes must be a string' }, { status: 400 });
    }
    const trimmed = notes.trim();
    if (trimmed.length > 2000) {
      return NextResponse.json(
        { error: 'Notes must be 2000 characters or fewer' },
        { status: 400 },
      );
    }
    sanitizedNotes = trimmed || null;
  }

  const elecParsed = parseMeterReadingInput(electricityMeterKwh, 'Electricity meter reading');
  if (!elecParsed.ok) {
    return NextResponse.json({ error: elecParsed.error }, { status: 400 });
  }
  const waterParsed = parseMeterReadingInput(waterMeterM3, 'Water meter reading');
  if (!waterParsed.ok) {
    return NextResponse.json({ error: waterParsed.error }, { status: 400 });
  }

  let sanitizedMeterNotes: string | null = null;
  if (meterNotes !== undefined && meterNotes !== null) {
    if (typeof meterNotes !== 'string') {
      return NextResponse.json({ error: 'Meter notes must be a string' }, { status: 400 });
    }
    const trimmed = meterNotes.trim();
    if (trimmed.length > 500) {
      return NextResponse.json(
        { error: 'Meter notes must be 500 characters or fewer' },
        { status: 400 },
      );
    }
    sanitizedMeterNotes = trimmed || null;
  }

  const tenancy = await prisma.tenancy.findUnique({
    where: { id: tenancyId },
    include: {
      tenant: { select: { id: true, name: true } },
      room: {
        include: {
          property: {
            include: {
              landlord: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
  });

  if (!tenancy) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  const landlordId = tenancy.room.property.landlordId;
  const isLandlord = landlordId === session.user.id;
  const isTenant = tenancy.tenantId === session.user.id;

  if (!isLandlord && !isTenant) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Tenancy" WHERE id = ${tenancyId} FOR UPDATE`;
    const freshTenancy = await tx.tenancy.findUnique({
      where: { id: tenancyId },
      select: { status: true, depositStatus: true, depositAmount: true },
    });
    if (!freshTenancy) {
      return { error: 'Tenancy not found', status: 404 as const, report: null };
    }

    const canCreateForStatus =
      reportType === 'MOVE_IN'
        ? canCreateMoveInConditionReport({
            tenancyStatus: freshTenancy.status,
            depositStatus: freshTenancy.depositStatus,
            depositAmount: freshTenancy.depositAmount,
          })
        : ['ACTIVE', 'EXPIRED', 'TERMINATED'].includes(freshTenancy.status);

    if (!canCreateForStatus) {
      const message =
        reportType === 'MOVE_IN'
          ? 'A move-in report can only be created after the agreement is signed and the deposit (if required) is confirmed.'
          : 'A condition report cannot be created for a tenancy that has not yet started.';
      return { error: message, status: 409 as const, report: null };
    }

    if (reportType !== 'INSPECTION') {
      const existing = await tx.conditionReport.findFirst({
        where: { tenancyId, type: reportType },
        select: { id: true },
      });
      if (existing) {
        return {
          error: `A ${reportType.toLowerCase().replace('_', '-')} report already exists for this tenancy.`,
          status: 409 as const,
          report: null,
        };
      }
    }

    const report = await tx.conditionReport.create({
      data: {
        tenancyId,
        type: reportType,
        notes: sanitizedNotes,
        electricityMeterKwh: elecParsed.value,
        waterMeterM3: waterParsed.value,
        meterNotes: sanitizedMeterNotes,
        createdById: session.user.id,
      },
    });
    return { error: null, status: 201 as const, report };
  });

  if (txResult.error || !txResult.report) {
    return NextResponse.json({ error: txResult.error }, { status: txResult.status });
  }

  return NextResponse.json(txResult.report, { status: 201 });
}
