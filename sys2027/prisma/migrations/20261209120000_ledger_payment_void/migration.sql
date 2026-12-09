-- AlterTable
ALTER TABLE "LedgerEntry" ADD COLUMN "voidedAt" TIMESTAMP(3),
ADD COLUMN "voidedById" TEXT,
ADD COLUMN "voidReason" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "voidedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "LedgerEntry_voidedAt_idx" ON "LedgerEntry"("voidedAt");

-- CreateIndex
CREATE INDEX "Payment_voidedAt_idx" ON "Payment"("voidedAt");

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
