import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { validateUpload } from '@/lib/uploadValidation';
import { deletePrivateAsset, uploadDuitNowQr } from '@/lib/cloudinary';
import { duitNowQrFileHref } from '@/lib/privateFiles';

const MAX_QR_BYTES = 5 * 1024 * 1024;

// POST /api/profile/duitnow-qr — upload or replace landlord's private DuitNow QR
export async function POST(request: NextRequest) {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const rate = await enforceLimit(
    uploadRateLimit,
    session.user.id,
    'Too many uploads. Please wait a while before uploading again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  let uploaded: { url: string; publicId: string } | null = null;
  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Invalid form data.' }, { status: 400 });
    }

    const validation = await validateUpload(formData.get('file'), {
      allowed: ['jpeg', 'png', 'webp'],
      maxBytes: MAX_QR_BYTES,
    });
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    uploaded = await uploadDuitNowQr(validation.file.buffer, validation.file.mimeType);

    const previous = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { duitNowQrUrl: true, duitNowQrPublicId: true },
      });
      await tx.user.update({
        where: { id: session.user.id },
        data: {
          duitNowQrUrl: uploaded!.url,
          duitNowQrPublicId: uploaded!.publicId,
        },
      });
      return existing;
    });

    if (previous?.duitNowQrUrl && previous.duitNowQrPublicId) {
      await deletePrivateAsset({
        url: previous.duitNowQrUrl,
        publicId: previous.duitNowQrPublicId,
      }).catch(() => null);
    }

    return NextResponse.json({
      ok: true,
      qrUrl: `${duitNowQrFileHref(session.user.id)}?v=${Date.now()}`,
    });
  } catch (error) {
    if (uploaded) {
      await deletePrivateAsset(uploaded).catch(() => null);
    }
    console.error('DuitNow QR upload error:', error);
    return NextResponse.json(
      { error: 'Failed to upload DuitNow QR. Please try again.' },
      { status: 500 },
    );
  }
}

// DELETE /api/profile/duitnow-qr — remove landlord's private DuitNow QR
export async function DELETE() {
  const auth = await requireActiveSession(['LANDLORD']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  try {
    const previous = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { duitNowQrUrl: true, duitNowQrPublicId: true },
      });
      await tx.user.update({
        where: { id: session.user.id },
        data: {
          duitNowQrUrl: null,
          duitNowQrPublicId: null,
        },
      });
      return existing;
    });

    if (previous?.duitNowQrUrl && previous.duitNowQrPublicId) {
      await deletePrivateAsset({
        url: previous.duitNowQrUrl,
        publicId: previous.duitNowQrPublicId,
      }).catch(() => null);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DuitNow QR delete error:', error);
    return NextResponse.json(
      { error: 'Failed to remove DuitNow QR. Please try again.' },
      { status: 500 },
    );
  }
}
