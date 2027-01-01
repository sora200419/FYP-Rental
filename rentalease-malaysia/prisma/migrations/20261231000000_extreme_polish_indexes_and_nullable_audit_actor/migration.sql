-- Make AuditLog.actorId nullable with ON DELETE SET NULL so automated cron
-- actions are not falsely attributed to landlords and user hard-deletes succeed.
ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS "AuditLog_actorId_fkey";
ALTER TABLE "AuditLog" ALTER COLUMN "actorId" DROP NOT NULL;
ALTER TABLE "AuditLog"
  ADD CONSTRAINT "AuditLog_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Missing foreign-key indexes
CREATE INDEX IF NOT EXISTS "User_deletedById_idx" ON "User"("deletedById");
CREATE INDEX IF NOT EXISTS "PropertyPhoto_uploadedById_idx" ON "PropertyPhoto"("uploadedById");
CREATE INDEX IF NOT EXISTS "Tenancy_renewalOfTenancyId_idx" ON "Tenancy"("renewalOfTenancyId");
CREATE INDEX IF NOT EXISTS "AgreementSignatureProof_uploadedById_idx" ON "AgreementSignatureProof"("uploadedById");
CREATE INDEX IF NOT EXISTS "AgreementSignatureProof_reviewedById_idx" ON "AgreementSignatureProof"("reviewedById");
CREATE INDEX IF NOT EXISTS "ConditionReport_acknowledgedById_idx" ON "ConditionReport"("acknowledgedById");
CREATE INDEX IF NOT EXISTS "ConditionReport_reviewedById_idx" ON "ConditionReport"("reviewedById");
CREATE INDEX IF NOT EXISTS "ConditionPhoto_uploadedById_idx" ON "ConditionPhoto"("uploadedById");
CREATE INDEX IF NOT EXISTS "Message_senderId_idx" ON "Message"("senderId");
CREATE INDEX IF NOT EXISTS "KycSubmission_reviewedById_idx" ON "KycSubmission"("reviewedById");
CREATE INDEX IF NOT EXISTS "MaintenancePhoto_uploadedById_idx" ON "MaintenancePhoto"("uploadedById");
CREATE INDEX IF NOT EXISTS "MaintenanceComment_authorId_idx" ON "MaintenanceComment"("authorId");

-- Hot-path composite indexes
CREATE INDEX IF NOT EXISTS "RentPayment_tenancyId_status_dueDate_idx" ON "RentPayment"("tenancyId", "status", "dueDate");
CREATE INDEX IF NOT EXISTS "Notification_userId_type_link_idx" ON "Notification"("userId", "type", "link");
