import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { deleteConditionPhoto } from '@/lib/cloudinary';
import { logAudit, getIp } from '@/lib/audit';
import { canDeleteConditionPhoto } from '@/lib/conditionReportWorkflow';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; photoId: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: reportId, photoId } = await params;

  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "ConditionReport" WHERE id = ${reportId} FOR UPDATE
    `;
    if (locked.length === 0) return { kind: 'not_found' as const };

    const photo = await tx.conditionPhoto.findFirst({
      where: {
        id: photoId,
        reportId,
        uploadedById: session.user.id,
      },
      include: {
        report: {
          select: { status: true, createdById: true },
        },
      },
    });

    if (!photo) return { kind: 'not_found' as const };

    if (
      !canDeleteConditionPhoto({
        status: photo.report.status,
        createdById: photo.report.createdById,
        uploadedById: photo.uploadedById,
        currentUserId: session.user.id,
      })
    ) {
      return { kind: 'forbidden_state' as const };
    }

    await tx.conditionPhoto.delete({ where: { id: photoId } });

    return {
      kind: 'deleted' as const,
      imageUrl: photo.imageUrl,
      publicId: photo.publicId,
      snapshot: {
        id: photo.id,
        reportId: photo.reportId,
        room: photo.room,
        uploadedById: photo.uploadedById,
      },
    };
  });

  if (result.kind === 'not_found') {
    return NextResponse.json(
      { error: 'Photo not found, not yours, or access denied' },
      { status: 404 },
    );
  }

  if (result.kind === 'forbidden_state') {
    return NextResponse.json(
      { error: 'Photos cannot be deleted from this report in its current state.' },
      { status: 409 },
    );
  }

  await logAudit({
    actorId: session.user.id,
    action: 'CONDITION_PHOTO_DELETED',
    entityName: 'ConditionPhoto',
    entityId: photoId,
    previousData: result.snapshot,
    ipAddress: getIp(request),
  });

  try {
    await deleteConditionPhoto({ url: result.imageUrl, publicId: result.publicId });
  } catch (err) {
    console.error('Cloudinary delete failed:', err);
  }

  return NextResponse.json({ message: 'Photo deleted.' });
}
