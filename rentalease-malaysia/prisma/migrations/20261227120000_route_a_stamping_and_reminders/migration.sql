-- AlterEnum
ALTER TYPE "AnchorRecordType" ADD VALUE 'STAMP_CERTIFICATE';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'RENT_DUE_SOON';
ALTER TYPE "NotificationType" ADD VALUE 'RENT_OVERDUE';
ALTER TYPE "NotificationType" ADD VALUE 'STAMP_DUTY_DEADLINE';

-- AlterTable
ALTER TABLE "Agreement" ADD COLUMN     "stampCertificatePublicId" TEXT,
ADD COLUMN     "stampCertificateReference" TEXT,
ADD COLUMN     "stampCertificateSha256" TEXT,
ADD COLUMN     "stampCertificateUrl" TEXT,
ADD COLUMN     "stampDutyPaidAmount" DECIMAL(10,2),
ADD COLUMN     "stampUploadedById" TEXT,
ADD COLUMN     "stampedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Agreement_status_stampedAt_idx" ON "Agreement"("status", "stampedAt");
