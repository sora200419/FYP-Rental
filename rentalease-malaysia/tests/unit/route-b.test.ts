import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || 'demo';
  process.env.CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY || 'test-key';
  process.env.CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET || 'test-secret';
});

import { hashResetToken, hashVerificationToken } from '@/lib/resetToken';
import { conditionPhotoFileHref } from '@/lib/privateFiles';
import { getAssetAccessUrl, isPrivateAssetUrl } from '@/lib/cloudinary';

describe('Route B unit helpers', () => {
  it('hashes verification tokens deterministically as 64-char SHA-256 hex', () => {
    const raw = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    const digest = hashVerificationToken(raw);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toBe(raw);
    expect(digest).toBe(hashResetToken(raw));
    expect(hashVerificationToken(raw)).toBe(digest);
  });

  it('builds encoded private proxy URLs for condition photos', () => {
    expect(conditionPhotoFileHref('photo_123')).toBe('/api/files/condition-photos/photo_123');
    expect(conditionPhotoFileHref('photo/with space')).toBe(
      '/api/files/condition-photos/photo%2Fwith%20space',
    );
  });

  it('distinguishes authenticated private URLs from legacy public condition photos', () => {
    const legacyPublic =
      'https://res.cloudinary.com/demo/image/upload/v1/rentalease/conditions/abc.jpg';
    const authenticatedPrivate =
      'https://res.cloudinary.com/demo/image/authenticated/s--sig--/v1/rentalease/conditions/abc.jpg';

    expect(isPrivateAssetUrl(legacyPublic)).toBe(false);
    expect(isPrivateAssetUrl(authenticatedPrivate)).toBe(true);

    expect(
      getAssetAccessUrl({
        url: legacyPublic,
        publicId: 'rentalease/conditions/abc',
      }),
    ).toBe(legacyPublic);

    const signed = getAssetAccessUrl({
      url: authenticatedPrivate,
      publicId: 'rentalease/conditions/abc',
    });
    expect(signed).toContain('signature=');
    expect(signed).toContain('expires_at=');
  });
});
