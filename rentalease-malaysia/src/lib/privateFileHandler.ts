import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { getAssetAccessUrl } from '@/lib/cloudinary';
import { proxyPrivateAsset } from '@/lib/privateFileResponse';

export type ActiveSession = Extract<
  Awaited<ReturnType<typeof requireActiveSession>>,
  { ok: true }
>['session'];

export interface AuthorizedPrivateAsset {
  url: string;
  publicId: string;
  format?: string | null;
}

interface TenancyPartyFields {
  tenantId: string;
  authorizedSignatoryUserId?: string | null;
  leasePartyType?: string | null;
  room: { property: { landlordId: string } };
  corporateOccupants?: { id: string }[];
}

export function canReadTenancyPrivateAsset(
  tenancy: TenancyPartyFields,
  session: ActiveSession,
  extraOwnerIds: (string | null | undefined)[] = [],
  allowCorporateOccupant = false,
): boolean {
  const userId = session.user.id;
  if (session.user.role === 'ADMIN') return true;
  if (extraOwnerIds.some((id) => id && id === userId)) return true;
  if (
    tenancy.tenantId === userId ||
    tenancy.authorizedSignatoryUserId === userId ||
    tenancy.room.property.landlordId === userId
  ) {
    return true;
  }
  return Boolean(
    allowCorporateOccupant &&
      tenancy.leasePartyType === 'CORPORATE' &&
      tenancy.corporateOccupants &&
      tenancy.corporateOccupants.length > 0,
  );
}

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header
    .split(',')
    .map((tag) => tag.trim())
    .some((tag) => tag === '*' || tag === etag || tag === `W/${etag}`);
}

/**
 * Shared zero-trust private asset endpoint handler.
 * Always verifies session + ownership BEFORE checking If-None-Match, then
 * short-circuits unchanged bytes with 304 to eliminate redundant Cloudinary
 * downloads while keeping every authorization check strictly live.
 */
export async function serveAuthorizedPrivateFile(
  request: NextRequest,
  resolveAsset: (session: ActiveSession) => Promise<AuthorizedPrivateAsset | null>,
): Promise<NextResponse> {
  const auth = await requireActiveSession();
  if (!auth.ok) return auth.response;

  const asset = await resolveAsset(auth.session);
  if (!asset) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const digest = createHash('sha256')
    .update(`${asset.publicId}:${asset.url}`)
    .digest('hex')
    .slice(0, 32);
  const etag = `"priv-${digest}"`;

  if (matchesIfNoneMatch(request.headers.get('if-none-match'), etag)) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': 'private, no-cache',
        'Referrer-Policy': 'no-referrer',
      },
    });
  }

  const response = await proxyPrivateAsset(getAssetAccessUrl(asset));
  try {
    response.headers?.set('ETag', etag);
  } catch {
    // Immutable Response headers from a test mock — leave intact.
  }
  return response;
}
