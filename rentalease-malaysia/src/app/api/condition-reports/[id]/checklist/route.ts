import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { canEditConditionChecklist } from '@/lib/conditionReportWorkflow';

const VALID_REASONS = [
  'PHOTO_UPLOADED',
  'NO_ISSUE_OBSERVED',
  'NOT_APPLICABLE',
  'CANNOT_ACCESS',
] as const;

const MAX_AREA_LENGTH = 80;
const MAX_CHECKLIST_ITEMS = 20;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: reportId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { area: areaRaw, completionReason } = body as {
    area?: unknown;
    completionReason?: unknown;
  };

  if (typeof areaRaw !== 'string' || areaRaw.trim().length === 0)
    return NextResponse.json({ error: 'area is required' }, { status: 400 });

  const area = areaRaw.trim();
  if (area.length > MAX_AREA_LENGTH)
    return NextResponse.json(
      { error: `area must be at most ${MAX_AREA_LENGTH} characters.` },
      { status: 400 },
    );

  if (
    typeof completionReason !== 'string' ||
    !VALID_REASONS.includes(completionReason as (typeof VALID_REASONS)[number])
  )
    return NextResponse.json(
      { error: `completionReason must be one of: ${VALID_REASONS.join(', ')}` },
      { status: 400 },
    );

  const validReason = completionReason as (typeof VALID_REASONS)[number];

  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "ConditionReport" WHERE id = ${reportId} FOR UPDATE
    `;
    if (locked.length === 0) return { kind: 'not_found' as const };

    const report = await tx.conditionReport.findFirst({
      where: {
        id: reportId,
        tenancy: {
          OR: [
            { tenantId: session.user.id },
            { room: { property: { landlordId: session.user.id } } },
          ],
        },
      },
      select: { id: true, status: true, type: true, createdById: true },
    });

    if (!report) return { kind: 'not_found' as const };

    if (
      !canEditConditionChecklist({
        type: report.type,
        status: report.status,
        createdById: report.createdById,
        currentUserId: session.user.id,
      })
    ) {
      return { kind: 'forbidden_state' as const };
    }

    const existing = await tx.evidenceChecklistItem.findUnique({
      where: { reportId_area: { reportId, area } },
      select: { id: true },
    });

    if (!existing) {
      const count = await tx.evidenceChecklistItem.count({ where: { reportId } });
      if (count >= MAX_CHECKLIST_ITEMS) {
        return { kind: 'limit_reached' as const };
      }
    }

    const item = await tx.evidenceChecklistItem.upsert({
      where: { reportId_area: { reportId, area } },
      create: { reportId, area, completionReason: validReason },
      update: { completionReason: validReason },
    });

    return { kind: 'ok' as const, item };
  });

  if (result.kind === 'not_found') {
    return NextResponse.json(
      { error: 'Report not found or access denied' },
      { status: 404 },
    );
  }
  if (result.kind === 'forbidden_state') {
    return NextResponse.json(
      { error: 'You cannot edit the checklist for this report right now.' },
      { status: 409 },
    );
  }
  if (result.kind === 'limit_reached') {
    return NextResponse.json(
      { error: `Maximum of ${MAX_CHECKLIST_ITEMS} checklist items per report.` },
      { status: 422 },
    );
  }

  return NextResponse.json(result.item, { status: 200 });
}
