import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canReadTenancyPrivateAsset, serveAuthorizedPrivateFile } from '@/lib/privateFileHandler';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ messageId: string }> },
) {
  const { messageId } = await params;
  return serveAuthorizedPrivateFile(request, async (session) => {
    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      select: {
        attachmentUrl: true,
        attachmentPublicId: true,
        senderId: true,
        receiverId: true,
        tenancy: {
          select: {
            tenantId: true,
            authorizedSignatoryUserId: true,
            room: { select: { property: { select: { landlordId: true } } } },
          },
        },
      },
    });
    if (
      !msg ||
      !msg.attachmentUrl ||
      !msg.attachmentPublicId ||
      !canReadTenancyPrivateAsset(msg.tenancy, session, [msg.senderId, msg.receiverId])
    ) {
      return null;
    }
    return { url: msg.attachmentUrl, publicId: msg.attachmentPublicId };
  });
}
