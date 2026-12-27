/**
 * Builds an RFC 5987-compliant Content-Disposition header value containing only
 * printable ASCII characters so Node/Undici never throws ByteString errors on
 * Unicode tenant/company names (Chinese, Tamil, etc.) or breaks on A/L and A/P slashes.
 */
export function buildPdfContentDisposition(nameOrCompany: string): string {
  const cleaned = nameOrCompany
    .replace(/[\u0000-\u001f\u007f]+/g, '')
    .replace(/[/\\?%*:|"<>;]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  const utf8Safe = cleaned || 'agreement';

  const asciiSafe =
    utf8Safe
      .replace(/[^\x20-\x7e]/g, '')
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '') || 'agreement';

  return `attachment; filename="tenancy-agreement-${asciiSafe}.pdf"; filename*=UTF-8''${encodeURIComponent(`tenancy-agreement-${utf8Safe}.pdf`)}`;
}

export function buildReceiptPdfContentDisposition(
  receiptCode: string,
  dueDateIso: string,
): string {
  const safeCode = receiptCode
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'receipt';

  const safeDate = /^\d{4}-\d{2}-\d{2}/.exec(dueDateIso)?.[0] ?? 'payment';
  const filename = `rent-receipt-${safeCode}-${safeDate}.pdf`;

  return `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function buildEvidenceBundleContentDisposition(
  tenancyId: string,
  format: 'pdf' | 'json',
): string {
  const shortId =
    tenancyId
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(-8)
      .toUpperCase() || 'TENANCY';
  const ext = format === 'json' ? 'json' : 'pdf';
  const prefix = format === 'json' ? 'evidence-manifest' : 'evidence-bundle';
  const filename = `${prefix}-${shortId}.${ext}`;
  return `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
