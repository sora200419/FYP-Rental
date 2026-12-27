import { randomUUID } from 'crypto';
import { v2 as cloudinary } from 'cloudinary';

// Initialise once. The SDK reads these credentials from environment variables.
// This file is server-only — never import it from any 'use client' component.
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

type UploadResult = { url: string; publicId: string };

function toDataUri(fileBuffer: Buffer, mimeType: string): string {
  return `data:${mimeType};base64,${fileBuffer.toString('base64')}`;
}

// Random public IDs: the uploader's original file name (which can contain a
// person's name or IC number) never ends up in a URL.
function newPublicId(): string {
  return `${Date.now()}-${randomUUID()}`;
}

// ─── Public assets ──────────────────────────────────────────────────────────
// Property photos are meant to be seen. Condition photos are only linked from
// pages that check ownership.

// Rent payment or deposit proof: a photo of a receipt or a PDF statement.
// Stored as authenticated `image` assets (Cloudinary handles PDFs as image).
export async function uploadProofDocument(
  fileBuffer: Buffer,
  mimeType: string,
  folder: 'rentalease/payment-proofs' | 'rentalease/deposit-proofs',
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder,
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
  });
  return { url: result.secure_url, publicId: result.public_id };
}

// Deletes a previously uploaded payment/deposit/refund proof from Cloudinary.
// Accepts either `{ url, publicId }` (preferred) or a bare `publicId` string.
export async function deletePaymentProof(
  asset: string | { url?: string | null; publicId: string },
): Promise<void> {
  if (typeof asset !== 'string' && asset.url) {
    const resourceType = asset.url.includes('/raw/') ? 'raw' : 'image';
    const type = isPrivateAssetUrl(asset.url) ? PRIVATE_TYPE : 'upload';
    await cloudinary.uploader
      .destroy(asset.publicId, { resource_type: resourceType, type })
      .catch(() => null);
    return;
  }

  const publicId = typeof asset === 'string' ? asset : asset.publicId;
  const authImg = await cloudinary.uploader
    .destroy(publicId, { resource_type: 'image', type: PRIVATE_TYPE })
    .catch(() => null);
  if (authImg?.result === 'ok') return;

  const pubImg = await cloudinary.uploader
    .destroy(publicId, { resource_type: 'image', type: 'upload' })
    .catch(() => null);
  if (pubImg?.result === 'ok') return;

  await cloudinary.uploader
    .destroy(publicId, { resource_type: 'raw', type: 'upload' })
    .catch(() => null);
}

// Condition report photo. Stored as an authenticated private asset without
// incoming transformation so original EXIF capture metadata (timestamp /
// camera model) is preserved for evidence.
export async function uploadConditionPhoto(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult & { imageMetadata: Record<string, unknown> | null }> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/conditions',
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
    image_metadata: true,
  });
  const imageMetadata =
    result.image_metadata && typeof result.image_metadata === 'object'
      ? (result.image_metadata as Record<string, unknown>)
      : null;
  return { url: result.secure_url, publicId: result.public_id, imageMetadata };
}

export async function deleteConditionPhoto(
  asset: string | { url?: string | null; publicId: string },
): Promise<void> {
  if (typeof asset !== 'string' && asset.url) {
    const type = isPrivateAssetUrl(asset.url) ? PRIVATE_TYPE : 'upload';
    await cloudinary.uploader
      .destroy(asset.publicId, { resource_type: 'image', type })
      .catch(() => null);
    return;
  }

  const publicId = typeof asset === 'string' ? asset : asset.publicId;
  const authImg = await cloudinary.uploader
    .destroy(publicId, { resource_type: 'image', type: PRIVATE_TYPE })
    .catch(() => null);
  if (authImg?.result === 'ok') return;

  await cloudinary.uploader
    .destroy(publicId, { resource_type: 'image', type: 'upload' })
    .catch(() => null);
}

export async function uploadPropertyPhoto(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/properties',
    public_id: newPublicId(),
    resource_type: 'image',
    transformation: [{ quality: 'auto', fetch_format: 'auto' }, { width: 2048, crop: 'limit' }],
  });
  return { url: result.secure_url, publicId: result.public_id };
}

export async function deletePropertyPhoto(publicId: string): Promise<void> {
  await cloudinary.uploader.destroy(publicId);
}

// Deposit refund transfer slip (image or PDF), uploaded by the landlord.
export async function uploadRefundProof(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/refund-proofs',
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
  });
  return { url: result.secure_url, publicId: result.public_id };
}

// ─── Private assets ─────────────────────────────────────────────────────────
// Identity documents (KYC IC front/back and selfie), signed agreement scans
// (which carry IC numbers and signatures), and payment/deposit/refund slips
// are uploaded as `authenticated` assets. Their stored URL cannot be opened
// directly; the app streams them from /api/files/* after checking who is asking.
//
// Assets uploaded before this change are still public (`upload` type). They
// keep working through the same endpoints until
// scripts/make-private-assets.ts converts them.

const PRIVATE_TYPE = 'authenticated' as const;
const SIGNED_LINK_TTL_SECONDS = 5 * 60;

export async function uploadKycImage(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/kyc',
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
    transformation: [{ quality: 'auto' }, { width: 1920, crop: 'limit' }],
  });
  return { url: result.secure_url, publicId: result.public_id };
}

// Signed hard copy of the agreement: a PDF scan or a phone photo. Cloudinary
// stores PDFs and photos alike as `image` resources.
export async function uploadAgreementSignatureProof(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/agreement-signature-proofs',
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
  });
  return { url: result.secure_url, publicId: result.public_id };
}

// Landlord DuitNow QR code image — stored as an authenticated private asset
// (PDPA safe) and served only through /api/files/duitnow-qr/[landlordId].
export async function uploadDuitNowQr(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/duitnow-qr',
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
  });
  return { url: result.secure_url, publicId: result.public_id };
}

// LHDN e-Duti Setem certificate (PDF or image) — stored as authenticated private asset
// and served only through /api/files/stamp-certificates/[agreementId].
export async function uploadStampCertificate(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/stamp-certificates',
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
  });
  return { url: result.secure_url, publicId: result.public_id };
}

// Maintenance & repair ticket photos — authenticated private assets served
// via /api/files/maintenance-photos/[photoId].
export async function uploadMaintenancePhoto(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/maintenance',
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
  });
  return { url: result.secure_url, publicId: result.public_id };
}

// Private tenancy message attachment (image or PDF) — authenticated private
// asset served via /api/files/message-attachments/[messageId].
export async function uploadMessageAttachment(
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const result = await cloudinary.uploader.upload(toDataUri(fileBuffer, mimeType), {
    folder: 'rentalease/messages',
    public_id: newPublicId(),
    type: PRIVATE_TYPE,
    resource_type: 'image',
  });
  return { url: result.secure_url, publicId: result.public_id };
}

/** True when a stored Cloudinary URL points at an authenticated (private) asset. */
export function isPrivateAssetUrl(url: string): boolean {
  return url.includes(`/${PRIVATE_TYPE}/`);
}

// File extension from a stored delivery URL, e.g. ".../v123/folder/id.jpg" → "jpg".
export function formatFromAssetUrl(url: string): string | null {
  const match = /\.([a-z0-9]+)(?:\?|$)/i.exec(url);
  return match ? match[1].toLowerCase() : null;
}

/**
 * A link the browser can open for a stored private asset. For assets still
 * stored publicly (uploaded before the switch) the stored URL is returned.
 * Callers must check that the requester may see the file first.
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

// Deletes a KYC image or signed agreement scan, whichever way it was stored.
export async function deletePrivateAsset(asset: { url: string; publicId: string }): Promise<void> {
  await cloudinary.uploader.destroy(asset.publicId, {
    resource_type: 'image',
    type: isPrivateAssetUrl(asset.url) ? PRIVATE_TYPE : 'upload',
  });
}

/** Converts a public (legacy) asset to authenticated. Used by the one-off migration script. */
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
