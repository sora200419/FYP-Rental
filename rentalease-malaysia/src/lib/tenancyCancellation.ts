import { prisma } from './prisma';
import { syncRoomAvailability } from './roomAvailability';
import { deletePaymentProof, deletePrivateAsset } from './cloudinary';
import { getUnstartedTenancyCancellationBlocker } from './tenancyLifecycle';

export class TenancyNotFoundError extends Error {
  constructor(message = 'Tenancy not found.') {
    super(message);
    this.name = 'TenancyNotFoundError';
  }
}

export class TenancyCancellationBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TenancyCancellationBlockedError';
  }
}

/**
 * Hard-deletes an invitation or a tenancy that has not started (decline,
 * withdraw, landlord cancel, invitation expiry) and frees its room.
 *
 * Re-locks the Tenancy row and checks getUnstartedTenancyCancellationBlocker
 * inside the transaction to prevent TOCTOU races against signing or deposit upload.
 */
export async function deleteUnstartedTenancy(params: {
  tenancyId: string;
  actorId: string | null;
  action: string;
  reason: string;
  ipAddress?: string | null;
}): Promise<void> {
  const assets = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Tenancy" WHERE id = ${params.tenancyId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new TenancyNotFoundError();
    }

    const tenancy = await tx.tenancy.findUnique({
      where: { id: params.tenancyId },
      select: {
        status: true,
        depositStatus: true,
        depositAmount: true,
        roomId: true,
        room: { select: { propertyId: true, property: { select: { landlordId: true } } } },
        agreement: {
          select: {
            status: true,
            signatureProofs: { select: { fileUrl: true, publicId: true } },
          },
        },
        depositProofs: { select: { imageUrl: true, publicId: true } },
      },
    });
    if (!tenancy) {
      throw new TenancyNotFoundError();
    }

    const blocker = getUnstartedTenancyCancellationBlocker({
      tenancyStatus: tenancy.status,
      depositStatus: tenancy.depositStatus,
      depositAmount: tenancy.depositAmount,
      agreementStatus: tenancy.agreement?.status,
    });
    if (blocker) {
      throw new TenancyCancellationBlockedError(blocker);
    }

    await tx.auditLog.create({
      data: {
        actorId: params.actorId,
        action: params.action,
        entityName: 'Tenancy',
        entityId: params.tenancyId,
        previousData: {
          propertyId: tenancy.room.propertyId,
          roomId: tenancy.roomId,
          landlordId: tenancy.room.property.landlordId,
        },
        ipAddress: params.ipAddress ?? null,
        reason: params.reason,
      },
    });
    // Rejected deposit proofs would otherwise block the delete (RESTRICT).
    await tx.depositProof.deleteMany({ where: { tenancyId: params.tenancyId } });
    await tx.tenancy.delete({ where: { id: params.tenancyId } });
    await syncRoomAvailability(tx, tenancy.roomId);

    return {
      depositProofs: tenancy.depositProofs,
      signatureProofs: tenancy.agreement?.signatureProofs ?? [],
    };
  });

  await Promise.allSettled([
    ...assets.depositProofs.map((p) =>
      deletePaymentProof({ url: p.imageUrl, publicId: p.publicId }),
    ),
    ...assets.signatureProofs.map((p) =>
      deletePrivateAsset({ url: p.fileUrl, publicId: p.publicId }),
    ),
  ]);
}
