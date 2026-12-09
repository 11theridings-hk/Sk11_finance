-- Accounts payable on Ledger EXPENSE rows.
ALTER TABLE "LedgerEntry" ADD COLUMN IF NOT EXISTS "isPayable" BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE "LedgerEntry" ADD COLUMN IF NOT EXISTS "payableDueDate" TIMESTAMP(3);
ALTER TABLE "LedgerEntry" ADD COLUMN IF NOT EXISTS "payablePaidAt" TIMESTAMP(3);
ALTER TABLE "LedgerEntry" ADD COLUMN IF NOT EXISTS "payablePaidNote" TEXT;

CREATE INDEX IF NOT EXISTS "LedgerEntry_isPayable_payablePaidAt_idx"
  ON "LedgerEntry"("isPayable", "payablePaidAt");
