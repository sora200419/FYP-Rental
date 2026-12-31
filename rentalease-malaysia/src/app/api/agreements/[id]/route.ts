import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { getIp } from '@/lib/audit';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;

  const outcome = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Agreement" WHERE id = ${id} FOR UPDATE
    `;
    if (locked.length === 0) return { kind: 'not_found' as const };

    const agreement = await tx.agreement.findUnique({
      where: { id },
      include: {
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
    if (!agreement) return { kind: 'not_found' as const };
    if (agreement.tenancy.room.property.landlordId !== session.user.id) {
      return { kind: 'forbidden' as const };
    }
    if (agreement.status !== 'DRAFT') {
      return { kind: 'conflict' as const };
    }

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: 'AGREEMENT_DELETED',
        entityName: 'Agreement',
        entityId: id,
        previousData: JSON.parse(JSON.stringify(agreement)),
        ipAddress: getIp(req),
      },
    });
    await tx.agreement.delete({ where: { id } });
    return { kind: 'deleted' as const };
  });

  if (outcome.kind === 'not_found') {
    return NextResponse.json({ error: 'Agreement not found' }, { status: 404 });
  }
  if (outcome.kind === 'forbidden') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (outcome.kind === 'conflict') {
    return NextResponse.json(
      { error: 'Only DRAFT agreements can be deleted.' },
      { status: 409 },
    );
  }

  return NextResponse.json({ message: 'Agreement deleted' });
}
