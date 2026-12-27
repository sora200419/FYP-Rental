import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { createNotification } from '@/lib/notifications';
import { getTenantConditionsHref } from '@/lib/conditionReports';
import {
  canReviewConditionReport,
  CONDITION_REPORT_COUNTER_REVIEW_STATUS,
} from '@/lib/conditionReportWorkflow';
import { createAndBroadcastAnchor, defaultAnchorLabel } from '@/lib/blockchainAnchors';
import { computeConditionReportHash } from '@/lib/evidenceHash';

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const report = await prisma.conditionReport.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, name: true, role: true } },
      reviewedBy: { select: { id: true, name: true } },
      tenancy: {
        include: {
          tenant: { select: { id: true, name: true } },
          room: {
            include: {
              property: { select: { landlordId: true, address: true } },
            },
          },
        },
      },
    },
  });

  if (!report)
    return NextResponse.json({ error: 'Report not found' }, { status: 404 });

  const landlordId = report.tenancy.room.property.landlordId;
  const tenantId = report.tenancy.tenant.id;
  const isLandlord = landlordId === session.user.id;
  const isTenant = tenantId === session.user.id;

  if (!isLandlord && !isTenant)
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });

  if (report.status !== CONDITION_REPORT_COUNTER_REVIEW_STATUS)
    return NextResponse.json(
      { error: 'Only counter evidence can be marked as disputed.' },
      { status: 409 },
    );

  if (
    !canReviewConditionReport({
      status: report.status,
      createdById: report.createdById,
      reviewedById: report.reviewedById,
      currentUserId: session.user.id,
    })
  )
    return NextResponse.json(
      { error: 'This report is not awaiting your review.' },
      { status: 409 },
    );

  const updated = await prisma.conditionReport.updateMany({
    where: {
      id,
      status: CONDITION_REPORT_COUNTER_REVIEW_STATUS,
      reviewedById: report.reviewedById,
    },
    data: {
      status: 'DISPUTED',
    },
  });

  if (updated.count === 0) {
    return NextResponse.json(
      { error: 'This report is no longer awaiting your review.' },
      { status: 409 },
    );
  }

  if (report.reviewedById) {
    const reportTypeLabel =
      report.type === 'MOVE_IN'
        ? 'Move-in'
        : report.type === 'MOVE_OUT'
          ? 'Move-out'
          : 'Inspection';
    const recipientIsLandlord = report.reviewedById === landlordId;

    await createNotification(
      report.reviewedById,
      'CONDITION_REPORT_DISPUTED',
      `${reportTypeLabel} condition report marked as disputed`,
      `${session.user.name ?? 'The other party'} reviewed your counter evidence and kept the report disputed for ${report.tenancy.room.property.address}.`,
      recipientIsLandlord
        ? `/dashboard/landlord/tenancies/${report.tenancyId}/conditions`
        : getTenantConditionsHref(report.tenancyId),
    );
  }

  after(async () => {
    try {
      const fullReport = await prisma.conditionReport.findUnique({
        where: { id },
        select: {
          id: true,
          tenancyId: true,
          type: true,
          status: true,
          notes: true,
          counterNote: true,
          electricityMeterKwh: true,
          waterMeterM3: true,
          meterNotes: true,
          reviewedAt: true,
          photos: {
            select: {
              id: true,
              room: true,
              caption: true,
              fileSha256: true,
              publicId: true,
              capturedAt: true,
              cameraModel: true,
            },
          },
          checklistItems: {
            select: {
              area: true,
              completionReason: true,
            },
          },
        },
      });
      if (!fullReport) return;
      const payloadHash = computeConditionReportHash(fullReport);
      await createAndBroadcastAnchor({
        tenancyId: fullReport.tenancyId,
        recordType: 'CONDITION_REPORT',
        entityId: fullReport.id,
        label: defaultAnchorLabel('CONDITION_REPORT', fullReport.type),
        payloadHash,
      });
    } catch (err) {
      console.error('[Blockchain] Disputed condition report anchor failed:', err);
    }
  });

  return NextResponse.json({ ok: true });
}
