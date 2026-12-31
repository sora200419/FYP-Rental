import { NextRequest, NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { prisma } from '@/lib/prisma';
import { getIp } from '@/lib/audit';

// DELETE — remove a co-tenant (landlord only)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; coTenantId: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id, coTenantId } = await params;
  const ip = getIp(request);

  const deleted = await prisma.$transaction(async (tx) => {
    const coTenant = await tx.coTenant.findFirst({
      where: {
        id: coTenantId,
        tenancy: {
          id,
          room: { property: { landlordId: session.user.id } },
        },
      },
    });
    if (!coTenant) return false;

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        action: 'CO_TENANT_DELETED',
        entityName: 'CoTenant',
        entityId: coTenantId,
        previousData: JSON.parse(JSON.stringify(coTenant)),
        ipAddress: ip,
      },
    });
    await tx.coTenant.delete({ where: { id: coTenantId } });
    return true;
  });

  if (!deleted) {
    return NextResponse.json({ error: 'Co-tenant not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
