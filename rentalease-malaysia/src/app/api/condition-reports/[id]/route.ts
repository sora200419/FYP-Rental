import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { deleteConditionPhoto } from '@/lib/cloudinary';
import { logAudit, getIp } from '@/lib/audit';
import { canDeleteConditionReport } from '@/lib/conditionReportWorkflow';
import { parseMeterReadingInput } from '@/lib/meterReadings';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  let body: {
    electricityMeterKwh?: number | string | null;
    waterMeterM3?: number | string | null;
    meterNotes?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const updateData: {
    electricityMeterKwh?: number | null;
    waterMeterM3?: number | null;
    meterNotes?: string | null;
  } = {};

  if ('electricityMeterKwh' in body) {
    const parsed = parseMeterReadingInput(body.electricityMeterKwh, 'Electricity meter reading');
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    updateData.electricityMeterKwh = parsed.value;
  }

  if ('waterMeterM3' in body) {
    const parsed = parseMeterReadingInput(body.waterMeterM3, 'Water meter reading');
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    updateData.waterMeterM3 = parsed.value;
  }

  if ('meterNotes' in body) {
    const raw = body.meterNotes;
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
      updateData.meterNotes = null;
    } else if (typeof raw !== 'string') {
      return NextResponse.json({ error: 'Meter notes must be text.' }, { status: 400 });
    } else if (raw.trim().length > 500) {
      return NextResponse.json({ error: 'Meter notes must be 500 characters or fewer.' }, { status: 400 });
    } else {
      updateData.meterNotes = raw.trim();
    }
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: 'No meter reading fields provided.' }, { status: 400 });
  }

  const { id } = await params;

  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "ConditionReport" WHERE id = ${id} FOR UPDATE
    `;
    if (locked.length === 0) return { kind: 'not_found' as const };

    const report = await tx.conditionReport.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        createdById: true,
      },
    });
    if (!report) return { kind: 'not_found' as const };

    const isCreator = report.createdById === session.user.id;
    if (!isCreator) {
      if (report.status === 'DRAFT') return { kind: 'not_found' as const };
      return { kind: 'forbidden' as const };
    }

    if (!['DRAFT', 'CORRECTION_REQUESTED'].includes(report.status)) {
      return { kind: 'locked' as const };
    }

    const updated = await tx.conditionReport.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        electricityMeterKwh: true,
        waterMeterM3: true,
        meterNotes: true,
      },
    });

    return { kind: 'updated' as const, report: updated };
  });

  if (result.kind === 'not_found') {
    return NextResponse.json({ error: 'Report not found' }, { status: 404 });
  }
  if (result.kind === 'forbidden') {
    return NextResponse.json(
      { error: 'Only the creator can update meter readings on this report.' },
      { status: 403 },
    );
  }
  if (result.kind === 'locked') {
    return NextResponse.json(
      { error: 'Meter readings can only be edited while the report is a draft or correction is requested.' },
      { status: 409 },
    );
  }

  return NextResponse.json({
    ok: true,
    report: {
      id: result.report.id,
      electricityMeterKwh:
        result.report.electricityMeterKwh !== null ? Number(result.report.electricityMeterKwh) : null,
      waterMeterM3:
        result.report.waterMeterM3 !== null ? Number(result.report.waterMeterM3) : null,
      meterNotes: result.report.meterNotes,
    },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "ConditionReport" WHERE id = ${id} FOR UPDATE
    `;
    if (locked.length === 0) return { kind: 'not_found' as const };

    const report = await tx.conditionReport.findUnique({
      where: { id },
      include: {
        photos: { select: { id: true, imageUrl: true, publicId: true } },
        tenancy: {
          include: {
            room: {
              include: {
                property: { select: { landlordId: true } },
              },
            },
          },
        },
      },
    });

    if (!report) return { kind: 'not_found' as const };

    const landlordId = report.tenancy.room.property.landlordId;
    const isCreator = report.createdById === session.user.id;
    const isLandlord = landlordId === session.user.id;

    // Never leak another party's draft report.
    if (!isCreator && report.status === 'DRAFT') {
      return { kind: 'not_found' as const };
    }

    if (!isCreator && !isLandlord) {
      return { kind: 'forbidden' as const };
    }

    if (!isCreator) {
      return { kind: 'forbidden_creator' as const };
    }

    if (
      !canDeleteConditionReport({
        status: report.status,
        createdById: report.createdById,
        currentUserId: session.user.id,
      })
    ) {
      return { kind: 'not_draft' as const };
    }

    await tx.conditionReport.delete({ where: { id } });

    return {
      kind: 'deleted' as const,
      photos: report.photos.map((p) => ({ url: p.imageUrl, publicId: p.publicId })),
      snapshot: {
        id: report.id,
        tenancyId: report.tenancyId,
        type: report.type,
        status: report.status,
        createdById: report.createdById,
        photoCount: report.photos.length,
      },
    };
  });

  if (result.kind === 'not_found') {
    return NextResponse.json({ error: 'Report not found' }, { status: 404 });
  }
  if (result.kind === 'forbidden') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (result.kind === 'forbidden_creator') {
    return NextResponse.json(
      { error: 'Only the creator can delete a draft condition report.' },
      { status: 403 },
    );
  }
  if (result.kind === 'not_draft') {
    return NextResponse.json(
      { error: 'Only DRAFT reports can be deleted.' },
      { status: 409 },
    );
  }

  await logAudit({
    actorId: session.user.id,
    action: 'CONDITION_REPORT_DELETED',
    entityName: 'ConditionReport',
    entityId: id,
    previousData: result.snapshot,
    ipAddress: getIp(req),
  });

  await Promise.allSettled(result.photos.map((photo) => deleteConditionPhoto(photo)));

  return NextResponse.json({ message: 'Condition report deleted' });
}
