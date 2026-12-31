/**
 * Hard-deletes specific users and ALL their dependent records.
 * Handles all current Prisma models (including Maintenance, BlockchainAnchor,
 * CorporateOccupant, AgreementSignatureProof, KYC, tokens, and AuditLog).
 *
 * Usage:
 *   npx tsx scripts/delete-users.ts <id1> <id2> ...
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function deleteUsers(userIds: string[]) {
  if (userIds.length === 0) {
    console.error('No user IDs provided.');
    process.exit(1);
  }

  console.log(`Preparing to delete ${userIds.length} user(s):\n  ${userIds.join('\n  ')}\n`);

  const tenancies = await prisma.tenancy.findMany({
    where: {
      OR: [
        { tenantId: { in: userIds } },
        { authorizedSignatoryUserId: { in: userIds } },
        { room: { property: { landlordId: { in: userIds } } } },
      ],
    },
    select: {
      id: true,
      depositRefund: { select: { id: true } },
    },
  });
  const tenancyIds = tenancies.map((t) => t.id);
  const refundIds = tenancies.flatMap((t) => (t.depositRefund ? [t.depositRefund.id] : []));

  const propertyIds = (
    await prisma.property.findMany({
      where: { landlordId: { in: userIds } },
      select: { id: true },
    })
  ).map((p) => p.id);

  const paymentIds = (
    await prisma.rentPayment.findMany({
      where: { tenancyId: { in: tenancyIds } },
      select: { id: true },
    })
  ).map((p) => p.id);

  const reportIds = (
    await prisma.conditionReport.findMany({
      where: { tenancyId: { in: tenancyIds } },
      select: { id: true },
    })
  ).map((r) => r.id);

  const ticketIds = (
    await prisma.maintenanceTicket.findMany({
      where: { tenancyId: { in: tenancyIds } },
      select: { id: true },
    })
  ).map((t) => t.id);

  await prisma.$transaction(async (tx) => {
    // Nullify optional cross-references pointing at target users.
    await tx.conditionReport.updateMany({
      where: { acknowledgedById: { in: userIds } },
      data: { acknowledgedById: null },
    });
    await tx.conditionReport.updateMany({
      where: { reviewedById: { in: userIds } },
      data: { reviewedById: null },
    });
    await tx.agreementSignatureProof.updateMany({
      where: { reviewedById: { in: userIds } },
      data: { reviewedById: null },
    });
    await tx.kycSubmission.updateMany({
      where: { reviewedById: { in: userIds } },
      data: { reviewedById: null },
    });
    await tx.corporateOccupant.updateMany({
      where: { linkedUserId: { in: userIds } },
      data: { linkedUserId: null, status: 'UNLINKED' },
    });
    await tx.user.updateMany({
      where: { deletedById: { in: userIds } },
      data: { deletedById: null },
    });
    await tx.auditLog.updateMany({
      where: { actorId: { in: userIds } },
      data: { actorId: null },
    });

    // Maintenance children & tickets
    if (ticketIds.length > 0) {
      await tx.maintenanceComment.deleteMany({ where: { ticketId: { in: ticketIds } } });
      await tx.maintenancePhoto.deleteMany({ where: { ticketId: { in: ticketIds } } });
      await tx.maintenanceTicket.deleteMany({ where: { id: { in: ticketIds } } });
    }
    await tx.maintenanceComment.deleteMany({ where: { authorId: { in: userIds } } });
    await tx.maintenancePhoto.deleteMany({ where: { uploadedById: { in: userIds } } });
    await tx.maintenanceTicket.deleteMany({ where: { reportedById: { in: userIds } } });

    // Deposit deductions → deposit refund
    if (refundIds.length > 0) {
      await tx.depositDeduction.deleteMany({ where: { refundId: { in: refundIds } } });
      await tx.depositRefund.deleteMany({ where: { id: { in: refundIds } } });
    }

    // Condition photos → condition reports
    if (reportIds.length > 0) {
      await tx.conditionPhoto.deleteMany({ where: { reportId: { in: reportIds } } });
      await tx.conditionReport.deleteMany({ where: { id: { in: reportIds } } });
    }
    await tx.conditionPhoto.deleteMany({ where: { uploadedById: { in: userIds } } });
    await tx.conditionReport.deleteMany({ where: { createdById: { in: userIds } } });

    // Payment proofs → rent payments
    if (paymentIds.length > 0) {
      await tx.paymentProof.deleteMany({ where: { paymentId: { in: paymentIds } } });
      await tx.rentPayment.deleteMany({ where: { id: { in: paymentIds } } });
    }
    await tx.paymentProof.deleteMany({ where: { uploadedById: { in: userIds } } });

    // Remaining tenancy children
    if (tenancyIds.length > 0) {
      await tx.depositProof.deleteMany({ where: { tenancyId: { in: tenancyIds } } });
      await tx.message.deleteMany({ where: { tenancyId: { in: tenancyIds } } });
      await tx.coTenant.deleteMany({ where: { tenancyId: { in: tenancyIds } } });
      await tx.corporateOccupant.deleteMany({ where: { tenancyId: { in: tenancyIds } } });
      await tx.blockchainAnchor.deleteMany({ where: { tenancyId: { in: tenancyIds } } });
      await tx.agreementPreferences.deleteMany({ where: { tenancyId: { in: tenancyIds } } });
      await tx.agreement.deleteMany({ where: { tenancyId: { in: tenancyIds } } });
      await tx.tenancy.updateMany({
        where: { renewalOfTenancyId: { in: tenancyIds } },
        data: { renewalOfTenancyId: null },
      });
      await tx.tenancy.deleteMany({ where: { id: { in: tenancyIds } } });
    }
    await tx.depositProof.deleteMany({ where: { uploadedById: { in: userIds } } });
    await tx.agreementSignatureProof.deleteMany({ where: { uploadedById: { in: userIds } } });
    await tx.message.deleteMany({
      where: { OR: [{ senderId: { in: userIds } }, { receiverId: { in: userIds } }] },
    });

    // Property children → properties
    if (propertyIds.length > 0) {
      await tx.propertyPhoto.deleteMany({ where: { propertyId: { in: propertyIds } } });
      await tx.room.deleteMany({ where: { propertyId: { in: propertyIds } } });
      await tx.property.deleteMany({ where: { id: { in: propertyIds } } });
    }
    await tx.propertyPhoto.deleteMany({ where: { uploadedById: { in: userIds } } });

    // Direct user relations
    await tx.notification.deleteMany({ where: { userId: { in: userIds } } });
    await tx.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
    await tx.emailVerificationToken.deleteMany({ where: { userId: { in: userIds } } });
    await tx.kycSubmission.deleteMany({ where: { userId: { in: userIds } } });

    const result = await tx.user.deleteMany({ where: { id: { in: userIds } } });
    console.log(`✓ Deleted ${result.count} user(s) and all their data.`);
  });
}

const ids = process.argv.slice(2);
deleteUsers(ids)
  .catch((err) => {
    console.error('Error:', err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
