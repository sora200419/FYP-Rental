import { NextRequest, NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { parseJson } from '@/lib/apiHelpers';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const bodySchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  icNumber: z.string().max(20).optional().nullable(),
  phone: z.string().max(20).optional().nullable(),
});

// GET — list co-tenants for a tenancy
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id } = await params;
  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      ...(session.user.role === 'LANDLORD'
        ? { room: { property: { landlordId: session.user.id } } }
        : { tenantId: session.user.id }),
    },
    select: { id: true },
  });
  if (!tenancy) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  const coTenants = await prisma.coTenant.findMany({
    where: { tenancyId: id },
    orderBy: { createdAt: 'asc' },
  });
  return NextResponse.json(coTenants);
}

// POST — add a co-tenant (landlord only)
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id,
      room: { property: { landlordId: auth.session.user.id } },
      status: { in: ['INVITED', 'PENDING', 'ACTIVE'] },
    },
    select: { id: true },
  });
  if (!tenancy) {
    return NextResponse.json({ error: 'Tenancy not found' }, { status: 404 });
  }

  const parsed = await parseJson(request, bodySchema);
  if (!parsed.ok) return parsed.response;

  const coTenant = await prisma.coTenant.create({
    data: { tenancyId: id, ...parsed.data },
  });
  return NextResponse.json(coTenant, { status: 201 });
}
