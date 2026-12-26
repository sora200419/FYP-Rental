-- Phase 4: Production query indexes for list pagination, cron expiry, dashboards, and audit log filtering.

-- User
CREATE INDEX "User_role_deletedAt_idx" ON "User"("role", "deletedAt");
CREATE INDEX "User_deletedAt_isSuspended_createdAt_idx" ON "User"("deletedAt", "isSuspended", "createdAt");

-- Room
CREATE INDEX "Room_propertyId_isAvailable_idx" ON "Room"("propertyId", "isAvailable");

-- PropertyPhoto
CREATE INDEX "PropertyPhoto_propertyId_order_createdAt_idx" ON "PropertyPhoto"("propertyId", "order", "createdAt");

-- Tenancy
CREATE INDEX "Tenancy_status_endDate_idx" ON "Tenancy"("status", "endDate");
CREATE INDEX "Tenancy_status_createdAt_idx" ON "Tenancy"("status", "createdAt");
CREATE INDEX "Tenancy_authorizedSignatoryUserId_idx" ON "Tenancy"("authorizedSignatoryUserId");
CREATE INDEX "Tenancy_roomId_status_idx" ON "Tenancy"("roomId", "status");
CREATE INDEX "Tenancy_depositStatus_status_idx" ON "Tenancy"("depositStatus", "status");

-- CoTenant
CREATE INDEX "CoTenant_tenancyId_idx" ON "CoTenant"("tenancyId");

-- Agreement
CREATE INDEX "Agreement_status_idx" ON "Agreement"("status");

-- RentPayment
CREATE INDEX "RentPayment_status_dueDate_idx" ON "RentPayment"("status", "dueDate");
CREATE INDEX "RentPayment_status_paidDate_idx" ON "RentPayment"("status", "paidDate");

-- ConditionPhoto
CREATE INDEX "ConditionPhoto_reportId_createdAt_idx" ON "ConditionPhoto"("reportId", "createdAt");

-- Notification
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- DepositDeduction
CREATE INDEX "DepositDeduction_refundId_createdAt_idx" ON "DepositDeduction"("refundId", "createdAt");

-- AuditLog
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_entityName_createdAt_idx" ON "AuditLog"("entityName", "createdAt");
