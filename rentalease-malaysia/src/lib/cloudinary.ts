import { randomUUID } from 'crypto';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';

// Initialise once. Server-only — never import from any 'use client' component.
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

type UploadResult = { url: string; publicId: string };
type AssetRef = string | { url?: string | null; publicId: string };

const PRIVATE_TYPE = 'authenticated' as const;
const SIGNED_LINK_TTL_SECONDS = 5 * 60;

// Random public IDs prevent uploader filenames (which may carry names/ICs) from leaking into URLs.
function newPublicId(): string {
  return `${Date.now()}-${randomUUID()}`;
}

/**
 * Streams a raw binary Buffer straight to Cloudinary without allocating a
 * +33% base64 data-URI string in serverless memory.
 */
function uploadBuffer(
  fileBuffer: Buffer,
  options: {
    folder: string;
    mimeType?: string;
    isPrivate?: boolean;
    transformation?: Record<string, unknown>[];
    imageMetadata?: boolean;
  },
): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        public_id: newPublicId(),
        resource_type: 'image',
        ...(options.mimeType === 'application/pdf' ? { format: 'pdf' } : {}),
        ...(options.isPrivate ? { type: PRIVATE_TYPE } : {}),
        ...(options.transformation ? { transformation: options.transformation } : {}),
        ...(options.imageMetadata ? { image_metadata: true } : {}),
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error('Cloudinary upload returned no result'));
          return;
        }
        resolve(result);
      },
    );
    stream.end(fileBuffer);
  });
}

async function uploadSimple(
  fileBuffer: Buffer,
  mimeType: string,
  folder: string,
  opts?: { isPrivate?: boolean; transformation?: Record<string, unknown>[] },
): Promise<UploadResult> {
  const result = await uploadBuffer(fileBuffer, {
    folder,
    mimeType,
    isPrivate: opts?.isPrivate ?? true,
    transformation: opts?.transformation,
  });
  return { url: result.secure_url, publicId: result.public_id };
}

async function destroyAsset(
  asset: AssetRef,
  options?: { tryRaw?: boolean; swallowErrors?: boolean },
): Promise<void> {
  const swallow = options?.swallowErrors ?? true;
  const runDestroy = async (
    publicId: string,
    resource_type: 'image' | 'raw',
    type: 'authenticated' | 'upload',
  ) => {
    const promise = cloudinary.uploader.destroy(publicId, { resource_type, type });
    return swallow ? promise.catch(() => null) : promise;
  };

  if (typeof asset !== 'string' && asset.url) {
    const resourceType =
      options?.tryRaw && asset.url.includes('/raw/') ? 'raw' : 'image';
    const type = isPrivateAssetUrl(asset.url) ? PRIVATE_TYPE : 'upload';
    await runDestroy(asset.publicId, resourceType, type);
    return;
  }

  const publicId = typeof asset === 'string' ? asset : asset.publicId;
  const authImg = await runDestroy(publicId, 'image', PRIVATE_TYPE);
  if (authImg?.result === 'ok') return;

  const pubImg = await runDestroy(publicId, 'image', 'upload');
  if (pubImg?.result === 'ok' || !options?.tryRaw) return;

  await runDestroy(publicId, 'raw', 'upload');
}

// ─── Uploads ─────────────────────────────────────────────────────────────────

export const uploadProofDocument = (
  fileBuffer: Buffer,
  mimeType: string,
  folder: 'rentalease/payment-proofs' | 'rentalease/deposit-proofs',
): Promise<UploadResult> => uploadSimple(fileBuffer, mimeType, folder);

export async function uploadConditionPhoto(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult & { imageMetadata: Record<string, unknown> | null }> {
  // No incoming transform so original EXIF capture metadata is preserved for evidence.
  const result = await uploadBuffer(fileBuffer, {
    folder: 'rentalease/conditions',
    mimeType,
    isPrivate: true,
    imageMetadata: true,
  });
  const imageMetadata =
    result.image_metadata && typeof result.image_metadata === 'object'
      ? (result.image_metadata as Record<string, unknown>)
      : null;
  return { url: result.secure_url, publicId: result.public_id, imageMetadata };
}

export const uploadPropertyPhoto = (
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> =>
  uploadSimple(fileBuffer, mimeType, 'rentalease/properties', {
    isPrivate: false,
    transformation: [{ quality: 'auto', fetch_format: 'auto' }, { width: 2048, crop: 'limit' }],
  });

export const uploadRefundProof = (
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> => uploadSimple(fileBuffer, mimeType, 'rentalease/refund-proofs');

export const uploadKycImage = (
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> =>
  uploadSimple(fileBuffer, mimeType, 'rentalease/kyc', {
    transformation: [{ quality: 'auto' }, { width: 1920, crop: 'limit' }],
  });

export const uploadAgreementSignatureProof = (
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> => uploadSimple(fileBuffer, mimeType, 'rentalease/agreement-signature-proofs');

export const uploadDuitNowQr = (
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> => uploadSimple(fileBuffer, mimeType, 'rentalease/duitnow-qr');

export const uploadStampCertificate = (
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> => uploadSimple(fileBuffer, mimeType, 'rentalease/stamp-certificates');

export const uploadMaintenancePhoto = (
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> => uploadSimple(fileBuffer, mimeType, 'rentalease/maintenance');

export const uploadMessageAttachment = (
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> => uploadSimple(fileBuffer, mimeType, 'rentalease/messages');

// ─── Deletes ─────────────────────────────────────────────────────────────────

export const deletePaymentProof = (asset: AssetRef): Promise<void> =>
  destroyAsset(asset, { tryRaw: true });

export const deleteConditionPhoto = (asset: AssetRef): Promise<void> =>
  destroyAsset(asset, { tryRaw: false });

export async function deletePropertyPhoto(publicId: string): Promise<void> {
  await cloudinary.uploader.destroy(publicId);
}

export const deletePrivateAsset = (asset: {
  url: string;
  publicId: string;
}): Promise<void> => destroyAsset(asset, { tryRaw: false, swallowErrors: false });

// ─── Private Asset Access & Migration ────────────────────────────────────────

/** True when a stored Cloudinary URL points at an authenticated (private) asset. */
export function isPrivateAssetUrl(url: string): boolean {
  return url.includes(`/${PRIVATE_TYPE}/`);
}

export function formatFromAssetUrl(url: string): string | null {
  const match = /\.([a-z0-9]+)(?:\?|$)/i.exec(url);
  return match ? match[1].toLowerCase() : null;
}

/**
 * A link the browser can open for a stored private asset. For assets still
 * stored publicly (legacy) the stored URL is returned. Callers must verify
 * authorization before calling.
 */
export function getAssetAccessUrl(asset: {
  url: string;
  publicId: string;
  format?: string | null;
}): string {
  if (!isPrivateAssetUrl(asset.url)) return asset.url;

  const resourceType = asset.url.includes('/raw/') ? 'raw' : 'image';
  const format =
    asset.format ??
    formatFromAssetUrl(asset.url) ??
    (resourceType === 'raw' ? 'pdf' : 'jpg');
  return cloudinary.utils.private_download_url(asset.publicId, format, {
    type: PRIVATE_TYPE,
    resource_type: resourceType,
    expires_at: Math.floor(Date.now() / 1000) + SIGNED_LINK_TTL_SECONDS,
  });
}

/** Converts a public (legacy) asset to authenticated. Used by the migration script. */
export async function makeAssetPrivate(
  publicId: string,
  resourceType: 'image' | 'raw' = 'image',
): Promise<UploadResult> {
  const result = await cloudinary.uploader.rename(publicId, publicId, {
    resource_type: resourceType,
    type: 'upload',
    to_type: PRIVATE_TYPE,
    overwrite: true,
    invalidate: true,
  });
  return { url: result.secure_url, publicId: result.public_id };
}
