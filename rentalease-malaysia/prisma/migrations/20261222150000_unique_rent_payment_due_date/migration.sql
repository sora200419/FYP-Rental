-- DropIndex
DROP INDEX "RentPayment_tenancyId_dueDate_idx";

-- CreateIndex
CREATE UNIQUE INDEX "RentPayment_tenancyId_dueDate_key" ON "RentPayment"("tenancyId", "dueDate");
