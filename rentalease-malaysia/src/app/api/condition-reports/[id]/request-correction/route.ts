import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { createNotification } from '@/lib/notifications';
import { getTenantConditionsHref } from '@/lib/conditionReports';
import {
  CONDITION_REPORT_INITIAL_REVIEW_STATUSES,
  getReviewNotificationRecipient,
} from '@/lib/conditionReportWorkflow';

const MAX_NOTE_LENGTH = 2000;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { correctionNote: noteRaw } = body as { correctionNote?: unknown };

  if (typeof noteRaw !== 'string' || noteRaw.trim().length === 0)
    return NextResponse.json(
      { error: 'correctionNote is required and must not be empty.' },
      { status: 400 },
    );

  const correctionNote = noteRaw.trim();
  if (correctionNote.length > MAX_NOTE_LENGTH) {
    return NextResponse.json(
      { error: `correctionNote must be at most ${MAX_NOTE_LENGTH} characters.` },
      { status: 400 },
    );
  }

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

  if (report.createdById === session.user.id)
    return NextResponse.json(
      { error: 'You cannot request correction on your own report.' },
      { status: 400 },
    );

  if (
    !CONDITION_REPORT_INITIAL_REVIEW_STATUSES.includes(
      report.status as (typeof CONDITION_REPORT_INITIAL_REVIEW_STATUSES)[number],
    )
  )
    return NextResponse.json(
      { error: 'This report is not in a reviewable state.' },
      { status: 409 },
    );

  const updated = await prisma.conditionReport.updateMany({
    where: {
      id,
      status: { in: [...CONDITION_REPORT_INITIAL_REVIEW_STATUSES] },
    },
    data: {
      status: 'CORRECTION_REQUESTED',
      reviewDecision: 'CORRECTION_REQUESTED',
      reviewedAt: new Date(),
      reviewedById: session.user.id,
      correctionNote,
    },
  });

  if (updated.count === 0) {
    return NextResponse.json(
      { error: 'This report is no longer in a reviewable state.' },
      { status: 409 },
    );
  }

  const reportTypeLabel =
    report.type === 'MOVE_IN'
      ? 'Move-in'
      : report.type === 'MOVE_OUT'
        ? 'Move-out'
        : 'Inspection';
  const recipientId = getReviewNotificationRecipient({
    creatorId: session.user.id,
    landlordId,
    tenantId,
  });
  const recipientIsLandlord = recipientId === landlordId;

  await createNotification(
    recipientId,
    'CONDITION_REPORT_CORRECTION_REQUESTED',
    `Correction requested for ${reportTypeLabel.toLowerCase()} condition report`,
    `${session.user.name ?? 'The other party'} requested corrections: "${correctionNote.slice(0, 100)}"`,
    recipientIsLandlord
      ? `/dashboard/landlord/tenancies/${report.tenancyId}/conditions`
      : getTenantConditionsHref(report.tenancyId),
  );

  return NextResponse.json({ ok: true });
}
