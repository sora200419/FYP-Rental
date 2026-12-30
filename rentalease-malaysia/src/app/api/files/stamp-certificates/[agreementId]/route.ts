// GET /api/files/stamp-certificates/[agreementId]
// Streams an LHDN e-Duti Setem certificate through this origin (PDPA-protected).
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { requireActiveSession } from '@/lib/authz';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ agreementId: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { agreementId } = await params;
  const userId = session.user.id;
  const agreement = await prisma.agreement.findUnique({
    where: { id: agreementId },
    select: {
      stampCertificateUrl: true,
      stampCertificatePublicId: true,
      tenancy: {
        select: {
          tenantId: true,
          authorizedSignatoryUserId: true,
          leasePartyType: true,
          room: { select: { property: { select: { landlordId: true } } } },
          corporateOccupants: {
            where: { linkedUserId: userId, status: 'LINKED' },
            select: { id: true },
          },
        },
      },
    },
  });

  const tenancy = agreement?.tenancy;
  const isCorporateOccupant =
    tenancy?.leasePartyType === 'CORPORATE' && tenancy.corporateOccupants.length > 0;
  const allowed =
    agreement &&
    agreement.stampCertificateUrl &&
    agreement.stampCertificatePublicId &&
    tenancy &&
    (session.user.role === 'ADMIN' ||
      tenancy.tenantId === userId ||
      tenancy.authorizedSignatoryUserId === userId ||
      isCorporateOccupant ||
      tenancy.room.property.landlordId === userId);

  if (!allowed) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return proxyPrivateAsset(
    getAssetAccessUrl({
      url: agreement.stampCertificateUrl!,
      publicId: agreement.stampCertificatePublicId!,
    }),
  );
}
