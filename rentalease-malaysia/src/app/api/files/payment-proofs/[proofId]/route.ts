// GET /api/files/payment-proofs/[proofId]
// Streams a private rent payment slip through this origin. Allowed for the
// tenant (or corporate signatory), uploader, landlord of the tenancy, and admins.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { requireActiveSession } from '@/lib/authz';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ proofId: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { proofId } = await params;
  const proof = await prisma.paymentProof.findUnique({
    where: { id: proofId },
    select: {
      imageUrl: true,
      publicId: true,
      uploadedById: true,
      payment: {
        select: {
          tenancy: {
            select: {
              tenantId: true,
              authorizedSignatoryUserId: true,
              room: { select: { property: { select: { landlordId: true } } } },
            },
          },
        },
      },
    },
  });

  const userId = session.user.id;
  const tenancy = proof?.payment.tenancy;
  const allowed =
    proof &&
    tenancy &&
    (session.user.role === 'ADMIN' ||
      proof.uploadedById === userId ||
      tenancy.tenantId === userId ||
      tenancy.authorizedSignatoryUserId === userId ||
      tenancy.room.property.landlordId === userId);
  if (!allowed) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return proxyPrivateAsset(
    getAssetAccessUrl({
      url: proof.imageUrl,
      publicId: proof.publicId,
    }),
  );
}
