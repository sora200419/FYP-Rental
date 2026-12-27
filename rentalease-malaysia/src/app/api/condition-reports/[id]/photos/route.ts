import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireActiveSession } from '@/lib/authz';
import { enforceLimit, uploadRateLimit } from '@/lib/ratelimit';
import { validateUpload } from '@/lib/uploadValidation';
import { deleteConditionPhoto, uploadConditionPhoto } from '@/lib/cloudinary';
import { canUploadConditionPhoto } from '@/lib/conditionReportWorkflow';
import {
  extractPhotoExifFromBuffer,
  extractPhotoExifFromCloudinaryMetadata,
} from '@/lib/exif';
import { sha256Buffer } from '@/lib/evidenceHash';
import { conditionPhotoFileHref } from '@/lib/privateFiles';

const MAX_PHOTOS_PER_REPORT = 40;
const MAX_ROOM_LENGTH = 80;
const MAX_CAPTION_LENGTH = 500;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const { id: reportId } = await params;

  const report = await prisma.conditionReport.findFirst({
    where: {
      id: reportId,
      tenancy: {
        OR: [
          { tenantId: session.user.id },
          { room: { property: { landlordId: session.user.id } } },
        ],
      },
    },
    select: {
      id: true,
      status: true,
      createdById: true,
      _count: { select: { photos: true } },
    },
  });

  if (!report || (report.status === 'DRAFT' && report.createdById !== session.user.id))
    return NextResponse.json(
      { error: 'Report not found or access denied' },
      { status: 404 },
    );

  if (
    !canUploadConditionPhoto({
      status: report.status,
      createdById: report.createdById,
      currentUserId: session.user.id,
    })
  ) {
    return NextResponse.json(
      { error: 'You cannot upload photos to this report right now.' },
      { status: 409 },
    );
  }

  if (report._count.photos >= MAX_PHOTOS_PER_REPORT) {
    return NextResponse.json(
      { error: `Maximum of ${MAX_PHOTOS_PER_REPORT} photos per condition report.` },
      { status: 422 },
    );
  }

  const rate = await enforceLimit(
    uploadRateLimit,
    session.user.id,
    'Too many uploads. Please wait a while before uploading again.',
  );
  if (!rate.allowed) {
    return NextResponse.json({ error: rate.message }, { status: 429 });
  }

  let uploadedAsset: { url: string; publicId: string } | null = null;
  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Invalid form data.' }, { status: 400 });
    }

    const roomRaw = formData.get('room');
    const captionRaw = formData.get('caption');

    if (typeof roomRaw !== 'string' || roomRaw.trim().length === 0)
      return NextResponse.json(
        { error: 'Room/area label is required' },
        { status: 400 },
      );

    const room = roomRaw.trim();
    if (room.length > MAX_ROOM_LENGTH)
      return NextResponse.json(
        { error: `Room/area label must be at most ${MAX_ROOM_LENGTH} characters.` },
        { status: 400 },
      );

    let caption: string | null = null;
    if (captionRaw !== null && captionRaw !== '') {
      if (typeof captionRaw !== 'string')
        return NextResponse.json({ error: 'Caption must be text.' }, { status: 400 });
      const trimmedCaption = captionRaw.trim();
      if (trimmedCaption.length > MAX_CAPTION_LENGTH)
        return NextResponse.json(
          { error: `Caption must be at most ${MAX_CAPTION_LENGTH} characters.` },
          { status: 400 },
        );
      caption = trimmedCaption.length > 0 ? trimmedCaption : null;
    }

    const validation = await validateUpload(formData.get('file'), {
      allowed: ['jpeg', 'png', 'webp', 'heic'],
    });
    if (!validation.ok)
      return NextResponse.json({ error: validation.error }, { status: 400 });

    const bufferExif = extractPhotoExifFromBuffer(validation.file.buffer);
    const { url, publicId, imageMetadata } = await uploadConditionPhoto(
      validation.file.buffer,
      validation.file.mimeType,
    );
    uploadedAsset = { url, publicId };

    const cloudExif = extractPhotoExifFromCloudinaryMetadata(imageMetadata);
    const capturedAt = bufferExif.capturedAt ?? cloudExif.capturedAt;
    const cameraModel = bufferExif.cameraModel ?? cloudExif.cameraModel;

    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "ConditionReport" WHERE id = ${reportId} FOR UPDATE
      `;
      if (locked.length === 0) return { kind: 'not_found' as const };

      const current = await tx.conditionReport.findUnique({
        where: { id: reportId },
        select: {
          status: true,
          createdById: true,
          _count: { select: { photos: true } },
        },
      });
      if (!current) return { kind: 'not_found' as const };

      if (
        !canUploadConditionPhoto({
          status: current.status,
          createdById: current.createdById,
          currentUserId: session.user.id,
        })
      ) {
        return { kind: 'forbidden_state' as const };
      }

      if (current._count.photos >= MAX_PHOTOS_PER_REPORT) {
        return { kind: 'limit_reached' as const };
      }

      const photo = await tx.conditionPhoto.create({
        data: {
          imageUrl: url,
          publicId,
          room,
          caption,
          capturedAt,
          cameraModel,
          fileSha256: sha256Buffer(validation.file.buffer),
          reportId,
          uploadedById: session.user.id,
        },
        select: {
          id: true,
          imageUrl: true,
          room: true,
          caption: true,
          capturedAt: true,
          cameraModel: true,
        },
      });

      return { kind: 'created' as const, photo };
    });

    if (result.kind !== 'created') {
      await deleteConditionPhoto(uploadedAsset).catch(() => {});
      uploadedAsset = null;
      if (result.kind === 'not_found') {
        return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
      }
      if (result.kind === 'limit_reached') {
        return NextResponse.json(
          { error: `Maximum of ${MAX_PHOTOS_PER_REPORT} photos per condition report.` },
          { status: 422 },
        );
      }
      return NextResponse.json(
        { error: 'You cannot upload photos to this report right now.' },
        { status: 409 },
      );
    }

    uploadedAsset = null;
    return NextResponse.json(
      {
        message: 'Photo uploaded.',
        photo: {
          ...result.photo,
          imageUrl: conditionPhotoFileHref(result.photo.id),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (uploadedAsset) {
      await deleteConditionPhoto(uploadedAsset).catch(() => {});
    }
    console.error('Condition photo upload error:', error);
    return NextResponse.json(
      { error: 'Upload failed. Please try again.' },
      { status: 500 },
    );
  }
}
