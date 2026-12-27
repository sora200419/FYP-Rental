import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, messageRateLimit, uploadRateLimit } from '@/lib/ratelimit';
import { validateUpload } from '@/lib/uploadValidation';
import { deletePrivateAsset, uploadMessageAttachment } from '@/lib/cloudinary';
import { isPdfAssetUrl, messageAttachmentFileHref } from '@/lib/privateFiles';

const DEFAULT_PAGE_LIMIT = 100;
const MAX_PAGE_LIMIT = 200;

type MessageWithAttachment = {
  id: string;
  content: string;
  read: boolean;
  createdAt: Date;
  tenancyId: string;
  senderId: string;
  receiverId: string;
  attachmentUrl: string | null;
  attachmentPublicId: string | null;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  attachmentSize: number | null;
  sender: { id: string; name: string; role: string };
};

function serializeMessage(msg: MessageWithAttachment) {
  const attachment = msg.attachmentUrl
    ? {
        url: messageAttachmentFileHref(msg.id),
        name: msg.attachmentName ?? 'Attachment',
        mimeType: msg.attachmentMimeType ?? 'application/octet-stream',
        size: msg.attachmentSize ?? 0,
        isPdf:
          msg.attachmentMimeType === 'application/pdf' ||
          isPdfAssetUrl(msg.attachmentUrl),
      }
    : null;

  return {
    id: msg.id,
    content: msg.content,
    read: msg.read,
    createdAt: msg.createdAt,
    tenancyId: msg.tenancyId,
    senderId: msg.senderId,
    receiverId: msg.receiverId,
    sender: msg.sender,
    attachment,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const tenancyId = request.nextUrl.searchParams.get('tenancyId');
  if (!tenancyId) {
    return NextResponse.json(
      { error: 'tenancyId is required' },
      { status: 400 },
    );
  }

  const rawLimit = Number(request.nextUrl.searchParams.get('limit'));
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(MAX_PAGE_LIMIT, Math.floor(rawLimit))
      : DEFAULT_PAGE_LIMIT;
  const before = request.nextUrl.searchParams.get('before');

  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id: tenancyId,
      OR: [
        { tenantId: session.user.id },
        { authorizedSignatoryUserId: session.user.id },
        { room: { property: { landlordId: session.user.id } } },
      ],
    },
    select: { id: true },
  });

  if (!tenancy) {
    return NextResponse.json(
      { error: 'Tenancy not found or access denied' },
      { status: 404 },
    );
  }

  if (before) {
    const cursorRow = await prisma.message.findFirst({
      where: { id: before, tenancyId },
      select: { id: true },
    });
    if (!cursorRow) {
      return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 });
    }
  }

  const rows = await prisma.message.findMany({
    where: { tenancyId },
    include: {
      sender: { select: { id: true, name: true, role: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const messages = page.reverse().map(serializeMessage);
  const nextBefore = hasMore ? messages[0].id : null;

  return NextResponse.json(
    { messages, hasMore, nextBefore },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

const markReadSchema = z.object({
  tenancyId: z.string().min(1),
});

export async function PATCH(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  }

  const { tenancyId } = parsed.data;
  const tenancy = await prisma.tenancy.findFirst({
    where: {
      id: tenancyId,
      OR: [
        { tenantId: session.user.id },
        { authorizedSignatoryUserId: session.user.id },
        { room: { property: { landlordId: session.user.id } } },
      ],
    },
    select: { id: true },
  });

  if (!tenancy) {
    return NextResponse.json(
      { error: 'Tenancy not found or access denied' },
      { status: 404 },
    );
  }

  const result = await prisma.message.updateMany({
    where: { tenancyId, receiverId: session.user.id, read: false },
    data: { read: true },
  });

  return NextResponse.json({ ok: true, updated: result.count });
}

const sendSchema = z.object({
  tenancyId: z.string().min(1),
  content: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

export async function POST(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    messageRateLimit,
    session.user.id,
    'You are sending messages too quickly. Please wait a moment.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  const contentType = request.headers.get('content-type') ?? '';
  const isMultipart = contentType.toLowerCase().includes('multipart/form-data');

  let tenancyId = '';
  let content = '';
  let fileEntry: FormDataEntryValue | null = null;

  if (isMultipart) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
    }
    tenancyId = String(formData.get('tenancyId') ?? '').trim();
    content = String(formData.get('content') ?? '').trim();
    const candidate = formData.get('file');
    fileEntry = candidate instanceof File && candidate.size > 0 ? candidate : null;

    if (!tenancyId) {
      return NextResponse.json({ error: 'tenancyId is required' }, { status: 400 });
    }
    if (content.length > 2000) {
      return NextResponse.json(
        { error: 'Message must be 2000 characters or fewer' },
        { status: 400 },
      );
    }
    if (!content && !fileEntry) {
      return NextResponse.json(
        { error: 'Message or attachment is required' },
        { status: 400 },
      );
    }
  } else {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parsed = sendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 },
      );
    }
    tenancyId = parsed.data.tenancyId;
    content = parsed.data.content;
  }

  let uploadedAsset: { url: string; publicId: string } | null = null;
  try {
    const tenancy = await prisma.tenancy.findFirst({
      where: {
        id: tenancyId,
        OR: [
          { tenantId: session.user.id },
          { authorizedSignatoryUserId: session.user.id },
          { room: { property: { landlordId: session.user.id } } },
        ],
      },
      include: {
        room: {
          include: {
            property: { select: { landlordId: true } },
          },
        },
      },
    });

    if (!tenancy) {
      return NextResponse.json(
        { error: 'Tenancy not found or access denied' },
        { status: 404 },
      );
    }

    let attachmentData: {
      attachmentUrl: string;
      attachmentPublicId: string;
      attachmentName: string;
      attachmentMimeType: string;
      attachmentSize: number;
    } | null = null;

    if (fileEntry) {
      const uploadRate = await enforceLimit(
        uploadRateLimit,
        session.user.id,
        'Too many file uploads. Please wait before sending another attachment.',
      );
      if (!uploadRate.allowed) {
        return NextResponse.json({ error: uploadRate.message }, { status: 429 });
      }

      const validation = await validateUpload(fileEntry, {
        allowed: ['jpeg', 'png', 'webp', 'pdf'],
      });
      if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }

      const uploaded = await uploadMessageAttachment(
        validation.file.buffer,
        validation.file.mimeType,
      );
      uploadedAsset = uploaded;
      attachmentData = {
        attachmentUrl: uploaded.url,
        attachmentPublicId: uploaded.publicId,
        attachmentName: validation.file.name.slice(0, 180) || 'Attachment',
        attachmentMimeType: validation.file.mimeType,
        attachmentSize: validation.file.size,
      };
    }

    const landlordId = tenancy.room.property.landlordId;
    const receiverId =
      session.user.id === tenancy.tenantId ? landlordId : tenancy.tenantId;

    const message = await prisma.message.create({
      data: {
        tenancyId,
        senderId: session.user.id,
        receiverId,
        content,
        read: false,
        ...(attachmentData ?? {}),
      },
      include: {
        sender: { select: { id: true, name: true, role: true } },
      },
    });

    uploadedAsset = null;
    return NextResponse.json({ message: serializeMessage(message) }, { status: 201 });
  } catch (error) {
    if (uploadedAsset) {
      await deletePrivateAsset(uploadedAsset).catch(() => {});
    }
    console.error('Send message error:', error);
    return NextResponse.json(
      { error: 'Failed to send message' },
      { status: 500 },
    );
  }
}
