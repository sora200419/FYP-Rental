-- Phase 3: Malaysian rental domain fields (landlord payout / DuitNow QR, utility meter readings, EXIF metadata)
ALTER TABLE "User"
  ADD COLUMN "bankName" TEXT,
  ADD COLUMN "bankAccountNo" TEXT,
  ADD COLUMN "bankAccountHolder" TEXT,
  ADD COLUMN "duitNowQrUrl" TEXT,
  ADD COLUMN "duitNowQrPublicId" TEXT;

ALTER TABLE "ConditionReport"
  ADD COLUMN "electricityMeterKwh" DECIMAL(12,2),
  ADD COLUMN "waterMeterM3" DECIMAL(12,2),
  ADD COLUMN "meterNotes" TEXT;

ALTER TABLE "ConditionPhoto"
  ADD COLUMN "capturedAt" TIMESTAMP(3),
  ADD COLUMN "cameraModel" TEXT;
