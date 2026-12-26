// GET /api/files/duitnow-qr/[landlordId]
// Streams a landlord's private DuitNow QR image through this origin.
// Accessible by the landlord, admins, or tenants/corporate signatories linked to
// a tenancy under that landlord.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { requireActiveSession } from '@/lib/authz';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

const ALLOWED_TENANCY_STATUSES = [
  'INVITED',
  'PENDING',
  'ACTIVE',
  'EXPIRED',
  'TERMINATED',
] as const;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ landlordId: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { landlordId } = await params;

  const landlord = await prisma.user.findUnique({
    where: { id: landlordId },
    select: {
      id: true,
      role: true,
      duitNowQrUrl: true,
      duitNowQrPublicId: true,
    },
  });

  if (
    !landlord ||
    landlord.role !== 'LANDLORD' ||
    !landlord.duitNowQrUrl ||
    !landlord.duitNowQrPublicId
  ) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const userId = session.user.id;
  let allowed = session.user.role === 'ADMIN' || userId === landlord.id;

  if (!allowed) {
    const linkedTenancy = await prisma.tenancy.findFirst({
      where: {
        status: { in: [...ALLOWED_TENANCY_STATUSES] },
        room: { property: { landlordId: landlord.id } },
        OR: [
          { tenantId: userId },
          { authorizedSignatoryUserId: userId },
        ],
      },
      select: { id: true },
    });
    allowed = Boolean(linkedTenancy);
  }

  if (!allowed) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return proxyPrivateAsset(
    getAssetAccessUrl({
      url: landlord.duitNowQrUrl,
      publicId: landlord.duitNowQrPublicId,
    }),
  );
}
