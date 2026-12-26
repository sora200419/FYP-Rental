// GET /api/files/signature-proofs/[proofId]
// Streams a signed agreement scan through this origin. Allowed for the tenant
// (or corporate signatory), the uploader, the landlord of the tenancy, and admins.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { requireActiveSession } from '@/lib/authz';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

const FORMAT_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
  'image/heif': 'heic',
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ proofId: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { proofId } = await params;
  const proof = await prisma.agreementSignatureProof.findUnique({
    where: { id: proofId },
    select: {
      fileUrl: true,
      publicId: true,
      mimeType: true,
      uploadedById: true,
      agreement: {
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
  const tenancy = proof?.agreement.tenancy;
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
      url: proof.fileUrl,
      publicId: proof.publicId,
      format: FORMAT_BY_MIME[proof.mimeType] ?? null,
    }),
  );
}
