-- CreateEnum
CREATE TYPE "AnchorRecordType" AS ENUM ('AGREEMENT_TEXT', 'SIGNATURE_PROOF', 'CONDITION_REPORT', 'DEPOSIT_SETTLEMENT');

-- CreateEnum
CREATE TYPE "AnchorStatus" AS ENUM ('PENDING', 'BROADCAST', 'CONFIRMED', 'FAILED');

-- AlterTable
ALTER TABLE "AgreementSignatureProof" ADD COLUMN     "fileSha256" TEXT;

-- AlterTable
ALTER TABLE "ConditionPhoto" ADD COLUMN     "fileSha256" TEXT;

-- AlterTable
ALTER TABLE "DepositRefund" ADD COLUMN     "paidProofSha256" TEXT;

-- CreateTable
CREATE TABLE "BlockchainAnchor" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "recordType" "AnchorRecordType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "payloadPrefix" TEXT NOT NULL DEFAULT 'RentalEase:sha256:',
    "txHash" TEXT,
    "network" TEXT NOT NULL DEFAULT 'sepolia',
    "status" "AnchorStatus" NOT NULL DEFAULT 'PENDING',
    "blockNumber" INTEGER,
    "blockTimestamp" TIMESTAMP(3),
    "signerAddress" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlockchainAnchor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BlockchainAnchor_txHash_key" ON "BlockchainAnchor"("txHash");

-- CreateIndex
CREATE INDEX "BlockchainAnchor_tenancyId_createdAt_idx" ON "BlockchainAnchor"("tenancyId", "createdAt");

-- CreateIndex
CREATE INDEX "BlockchainAnchor_status_attempts_lastAttemptAt_idx" ON "BlockchainAnchor"("status", "attempts", "lastAttemptAt");

-- CreateIndex
CREATE INDEX "BlockchainAnchor_payloadHash_idx" ON "BlockchainAnchor"("payloadHash");

-- CreateIndex
CREATE UNIQUE INDEX "BlockchainAnchor_recordType_entityId_key" ON "BlockchainAnchor"("recordType", "entityId");

-- AddForeignKey
ALTER TABLE "BlockchainAnchor" ADD CONSTRAINT "BlockchainAnchor_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
