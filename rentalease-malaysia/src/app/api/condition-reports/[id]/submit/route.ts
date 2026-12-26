import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { createNotification } from '@/lib/notifications';
import { getTenantConditionsHref } from '@/lib/conditionReports';
import { getReviewNotificationRecipient } from '@/lib/conditionReportWorkflow';

const MOVE_IN_OUT_MIN_PHOTOS = 6;
const MOVE_IN_OUT_MIN_CHECKLIST = 4;
const INSPECTION_MIN_PHOTOS = 1;

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const report = await prisma.conditionReport.findFirst({
    where: {
      id,
      createdById: session.user.id,
    },
    include: {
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
      _count: {
        select: {
          photos: { where: { uploadedById: session.user.id } },
          checklistItems: true,
        },
      },
    },
  });

  if (!report)
    return NextResponse.json(
      { error: 'Report not found or you are not the creator' },
      { status: 404 },
    );

  if (!['DRAFT', 'CORRECTION_REQUESTED'].includes(report.status))
    return NextResponse.json(
      { error: 'Only DRAFT or CORRECTION_REQUESTED reports can be submitted.' },
      { status: 409 },
    );

  const photoCount = report._count.photos;
  const checklistCount = report._count.checklistItems;

  if (report.type !== 'INSPECTION') {
    if (photoCount < MOVE_IN_OUT_MIN_PHOTOS)
      return NextResponse.json(
        {
          error: `At least ${MOVE_IN_OUT_MIN_PHOTOS} photos are required for a ${report.type.replace('_', '-').toLowerCase()} report. Currently: ${photoCount}.`,
        },
        { status: 422 },
      );
    if (checklistCount < MOVE_IN_OUT_MIN_CHECKLIST)
      return NextResponse.json(
        {
          error: `At least ${MOVE_IN_OUT_MIN_CHECKLIST} evidence areas must be completed. Currently: ${checklistCount}.`,
        },
        { status: 422 },
      );
  } else {
    if (photoCount < INSPECTION_MIN_PHOTOS)
      return NextResponse.json(
        { error: 'At least 1 photo is required for an inspection report.' },
        { status: 422 },
      );
  }

  const updated = await prisma.conditionReport.updateMany({
    where: {
      id,
      createdById: session.user.id,
      status: { in: ['DRAFT', 'CORRECTION_REQUESTED'] },
    },
    data: {
      status: 'PENDING_REVIEW',
      submittedAt: new Date(),
      reviewDecision: null,
      reviewedById: null,
      reviewedAt: null,
      correctionNote: null,
    },
  });

  if (updated.count === 0) {
    return NextResponse.json(
      { error: 'Report status changed. Please refresh and try again.' },
      { status: 409 },
    );
  }

  const landlordId = report.tenancy.room.property.landlordId;
  const recipientId = getReviewNotificationRecipient({
    creatorId: report.createdById,
    landlordId,
    tenantId: report.tenancy.tenant.id,
  });
  const recipientIsLandlord = recipientId === landlordId;
  const reportTypeLabel =
    report.type === 'MOVE_IN'
      ? 'Move-in'
      : report.type === 'MOVE_OUT'
        ? 'Move-out'
        : 'Inspection';

  if (!recipientIsLandlord) {
    await createNotification(
      recipientId,
      'CONDITION_REPORT_SUBMITTED',
      `${reportTypeLabel} condition report ready for review`,
      `Your landlord submitted a ${reportTypeLabel.toLowerCase()} condition report for ${report.tenancy.room.property.address}. Please review and respond.`,
      getTenantConditionsHref(report.tenancyId),
    );
  } else {
    await createNotification(
      recipientId,
      'CONDITION_REPORT_SUBMITTED',
      `${reportTypeLabel} condition report ready for review`,
      `${report.tenancy.tenant.name} submitted a ${reportTypeLabel.toLowerCase()} condition report. Please review and respond.`,
      `/dashboard/landlord/tenancies/${report.tenancyId}/conditions`,
    );
  }

  return NextResponse.json({ ok: true });
}
