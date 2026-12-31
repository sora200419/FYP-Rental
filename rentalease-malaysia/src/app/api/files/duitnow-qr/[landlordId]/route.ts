import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

const ALLOWED_TENANCY_STATUSES = [
  'INVITED',
  'PENDING',
  'ACTIVE',
  'EXPIRED',
  'TERMINATED',
] as const;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ landlordId: string }> },
) {
  const { landlordId } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
    const landlord = await prisma.user.findUnique({
      where: { id: landlordId },
      select: { id: true, role: true, duitNowQrUrl: true, duitNowQrPublicId: true },
    });
    if (
      !landlord ||
      landlord.role !== 'LANDLORD' ||
      !landlord.duitNowQrUrl ||
      !landlord.duitNowQrPublicId
    ) {
      return null;
    }
    const userId = session.user.id;
    let allowed = session.user.role === 'ADMIN' || userId === landlord.id;
    if (!allowed) {
      const linkedTenancy = await prisma.tenancy.findFirst({
        where: {
          status: { in: [...ALLOWED_TENANCY_STATUSES] },
          room: { property: { landlordId: landlord.id } },
          OR: [{ tenantId: userId }, { authorizedSignatoryUserId: userId }],
        },
        select: { id: true },
      });
      allowed = Boolean(linkedTenancy);
    }
    return allowed ? { url: landlord.duitNowQrUrl, publicId: landlord.duitNowQrPublicId } : null;
  });
}
