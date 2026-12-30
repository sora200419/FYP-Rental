// GET /api/files/condition-photos/[photoId]
// Streams a private condition report photo through this origin. Allowed for
// the landlord, tenant (or corporate signatory), uploader, and admins.
// Photos on DRAFT reports remain hidden from everyone except the report creator and admins.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { requireActiveSession } from '@/lib/authz';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ photoId: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const userId = session.user.id;
  const { photoId } = await params;
  const photo = await prisma.conditionPhoto.findUnique({
    where: { id: photoId },
    select: {
      imageUrl: true,
      publicId: true,
      uploadedById: true,
      report: {
        select: {
          status: true,
          createdById: true,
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
      },
    },
  });

  const isAdmin = session.user.role === 'ADMIN';
  const report = photo?.report;
  const tenancy = report?.tenancy;

  if (!photo || !report || !tenancy) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  // Never leak another party's draft condition report evidence.
  if (report.status === 'DRAFT' && !isAdmin && report.createdById !== userId) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const isCorporateOccupant =
    tenancy.leasePartyType === 'CORPORATE' && tenancy.corporateOccupants.length > 0;
  const allowed =
    isAdmin ||
    photo.uploadedById === userId ||
    tenancy.tenantId === userId ||
    tenancy.authorizedSignatoryUserId === userId ||
    isCorporateOccupant ||
    tenancy.room.property.landlordId === userId;

  if (!allowed) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return proxyPrivateAsset(
    getAssetAccessUrl({
      url: photo.imageUrl,
      publicId: photo.publicId,
    }),
  );
}
