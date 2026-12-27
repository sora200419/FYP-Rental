// GET /api/files/message-attachments/[messageId]
// Streams a private tenancy message attachment (image or PDF) through this origin.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { requireActiveSession } from '@/lib/authz';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ messageId: string }> },
) {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { messageId } = await params;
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

  const userId = session.user.id;
  const tenancy = msg?.tenancy;
  const allowed =
    msg &&
    msg.attachmentUrl &&
    msg.attachmentPublicId &&
    tenancy &&
    (session.user.role === 'ADMIN' ||
      msg.senderId === userId ||
      msg.receiverId === userId ||
      tenancy.tenantId === userId ||
      tenancy.authorizedSignatoryUserId === userId ||
      tenancy.room.property.landlordId === userId);

  if (!allowed) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return proxyPrivateAsset(
    getAssetAccessUrl({
      url: msg.attachmentUrl!,
      publicId: msg.attachmentPublicId!,
    }),
  );
}
