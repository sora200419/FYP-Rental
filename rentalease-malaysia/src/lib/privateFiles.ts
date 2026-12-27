// Links to private files (KYC images, signed agreement scans, bank transfer
// slips). These point at /api/files/* routes, which check who is asking and
// stream the bytes directly with private, no-store headers. Safe to import
// from client components.

export type KycImagePart = 'front' | 'back' | 'selfie';

export const KYC_IMAGE_PARTS: readonly KycImagePart[] = ['front', 'back', 'selfie'];

export function kycImageHref(submissionId: string, part: KycImagePart): string {
  return `/api/files/kyc/${encodeURIComponent(submissionId)}/${part}`;
}

export function signatureProofFileHref(proofId: string): string {
  return `/api/files/signature-proofs/${encodeURIComponent(proofId)}`;
}

export function paymentProofFileHref(proofId: string): string {
  return `/api/files/payment-proofs/${encodeURIComponent(proofId)}`;
}

export function depositProofFileHref(proofId: string): string {
  return `/api/files/deposit-proofs/${encodeURIComponent(proofId)}`;
}

export function refundProofFileHref(refundId: string): string {
  return `/api/files/refund-proofs/${encodeURIComponent(refundId)}`;
}

export function duitNowQrFileHref(landlordId: string): string {
  return `/api/files/duitnow-qr/${encodeURIComponent(landlordId)}`;
}

export function stampCertificateFileHref(agreementId: string): string {
  return `/api/files/stamp-certificates/${encodeURIComponent(agreementId)}`;
}

export function conditionPhotoFileHref(photoId: string): string {
  return `/api/files/condition-photos/${encodeURIComponent(photoId)}`;
}

export function maintenancePhotoFileHref(photoId: string): string {
  return `/api/files/maintenance-photos/${encodeURIComponent(photoId)}`;
}

export function messageAttachmentFileHref(messageId: string): string {
  return `/api/files/message-attachments/${encodeURIComponent(messageId)}`;
}

export function isPdfAssetUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return /\.pdf(?:$|\?)/i.test(url);
}
