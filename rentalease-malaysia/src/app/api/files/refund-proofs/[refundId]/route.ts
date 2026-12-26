// GET /api/files/refund-proofs/[refundId]
// Streams a private deposit refund transfer slip through this origin. Allowed
// for the tenant (or corporate signatory), landlord of the tenancy, and admins.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { requireActiveSession } from '@/lib/authz';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ refundId: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { refundId } = await params;
  const refund = await prisma.depositRefund.findUnique({
    where: { id: refundId },
    select: {
      paidProofUrl: true,
      paidProofPublicId: true,
      tenancy: {
        select: {
          tenantId: true,
          authorizedSignatoryUserId: true,
          room: { select: { property: { select: { landlordId: true } } } },
        },
      },
    },
  });

  const userId = session.user.id;
  const tenancy = refund?.tenancy;
  if (
    !refund ||
    !refund.paidProofUrl ||
    !refund.paidProofPublicId ||
    !tenancy ||
    !(
      session.user.role === 'ADMIN' ||
      tenancy.tenantId === userId ||
      tenancy.authorizedSignatoryUserId === userId ||
      tenancy.room.property.landlordId === userId
    )
  ) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return proxyPrivateAsset(
    getAssetAccessUrl({
      url: refund.paidProofUrl,
      publicId: refund.paidProofPublicId,
    }),
  );
}
