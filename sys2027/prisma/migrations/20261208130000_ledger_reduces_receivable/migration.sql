-- AlterTable
ALTER TABLE "LedgerEntry" ADD COLUMN "reducesReceivable" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "LedgerEntry_projectId_reducesReceivable_idx" ON "LedgerEntry"("projectId", "reducesReceivable");
