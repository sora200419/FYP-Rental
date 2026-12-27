import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { createNotification } from '@/lib/notifications';
import { getTenantConditionsHref } from '@/lib/conditionReports';
import {
  canReviewConditionReport,
  CONDITION_REPORT_COUNTER_REVIEW_STATUS,
  CONDITION_REPORT_INITIAL_REVIEW_STATUSES,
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
      _count: { select: { photos: true } },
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

  if (report._count.photos === 0)
    return NextResponse.json(
      { error: 'A report with no photos cannot be accepted.' },
      { status: 422 },
    );

  const isCounterEvidenceReview =
    report.status === CONDITION_REPORT_COUNTER_REVIEW_STATUS;
  const now = new Date();
  const updated = await prisma.conditionReport.updateMany({
    where: isCounterEvidenceReview
      ? {
          id,
          status: CONDITION_REPORT_COUNTER_REVIEW_STATUS,
          reviewedById: report.reviewedById,
        }
      : {
          id,
          status: { in: [...CONDITION_REPORT_INITIAL_REVIEW_STATUSES] },
        },
    data: {
      status: 'ACCEPTED',
      reviewDecision: 'ACCEPTED',
      reviewedAt: now,
      reviewedById: session.user.id,
      acknowledgedAt: now,
      acknowledgedById: session.user.id,
    },
  });

  if (updated.count === 0) {
    return NextResponse.json(
      { error: 'This report is no longer awaiting your review.' },
      { status: 409 },
    );
  }

  const reportTypeLabel =
    report.type === 'MOVE_IN'
      ? 'Move-in'
      : report.type === 'MOVE_OUT'
        ? 'Move-out'
        : 'Inspection';
  const notificationRecipientId =
    isCounterEvidenceReview && report.reviewedById
      ? report.reviewedById
      : report.createdBy.id;
  const notificationRecipientIsLandlord = notificationRecipientId === landlordId;

  await createNotification(
    notificationRecipientId,
    'CONDITION_REPORT_ACCEPTED',
    `${reportTypeLabel} condition report accepted`,
    `${session.user.name ?? 'The other party'} accepted your ${reportTypeLabel.toLowerCase()} condition report for ${report.tenancy.room.property.address}.`,
    notificationRecipientIsLandlord
      ? `/dashboard/landlord/tenancies/${report.tenancyId}/conditions`
      : getTenantConditionsHref(report.tenancyId),
  );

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
      console.error('[Blockchain] Condition report anchor failed:', err);
    }
  });

  return NextResponse.json({ ok: true });
}
