-- Link Payment ↔ LedgerEntry so every collection is visible on the cash ledger.
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "ledgerEntryId" TEXT;

CREATE INDEX IF NOT EXISTS "Payment_ledgerEntryId_idx" ON "Payment"("ledgerEntryId");

ALTER TABLE "Payment" DROP CONSTRAINT IF EXISTS "Payment_ledgerEntryId_fkey";
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_ledgerEntryId_fkey"
  FOREIGN KEY ("ledgerEntryId") REFERENCES "LedgerEntry"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Link payments that were created by Ledger FIFO (method = ledger) to existing
-- reducesReceivable ledger rows on the same project + paidAt day.
UPDATE "Payment" AS p
SET "ledgerEntryId" = matched.ledger_id
FROM (
  SELECT
    p2.id AS payment_id,
    (
      SELECT le.id
      FROM "LedgerEntry" le
      INNER JOIN "Receivable" r2 ON r2.id = p2."receivableId"
      WHERE le."projectId" = r2."projectId"
        AND le."reducesReceivable" = TRUE
        AND le.type = 'INCOME'
        AND le.date = p2."paidAt"
      ORDER BY le."createdAt" ASC
      LIMIT 1
    ) AS ledger_id
  FROM "Payment" p2
  WHERE p2."ledgerEntryId" IS NULL
    AND p2.method = 'ledger'
) AS matched
WHERE p.id = matched.payment_id
  AND matched.ledger_id IS NOT NULL;

-- Backfill cash ledger for 登記收款 / PaymentBatch rows that never wrote Ledger.
DO $$
DECLARE
  rec RECORD;
  new_id TEXT;
BEGIN
  FOR rec IN
    SELECT
      p.id AS payment_id,
      p.amount,
      p."paidAt",
      p.note,
      p."recordedById",
      r."projectId",
      r.label
    FROM "Payment" p
    INNER JOIN "Receivable" r ON r.id = p."receivableId"
    WHERE p."ledgerEntryId" IS NULL
  LOOP
    new_id := gen_random_uuid()::text;
    INSERT INTO "LedgerEntry" (
      id, type, date, amount, category, note, "projectId",
      "reducesReceivable", "createdById", "createdAt", "updatedAt"
    ) VALUES (
      new_id,
      'INCOME',
      rec."paidAt",
      rec.amount,
      '應收收款',
      COALESCE(rec.note, '補帳：應收收款／' || rec.label),
      rec."projectId",
      TRUE,
      rec."recordedById",
      NOW(),
      NOW()
    );
    UPDATE "Payment" SET "ledgerEntryId" = new_id WHERE id = rec.payment_id;
  END LOOP;
END $$;
