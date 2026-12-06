-- Public-ledger attachment taxonomy (付款通知 / 支付憑證 / 正式收據 / 其他)
DO $$ BEGIN
  CREATE TYPE "LedgerAttachmentKind" AS ENUM (
    'PAYMENT_NOTICE',
    'PAYMENT_PROOF',
    'FORMAL_RECEIPT',
    'OTHER'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Attachment"
  ADD COLUMN IF NOT EXISTS "ledgerKind" "LedgerAttachmentKind" NOT NULL DEFAULT 'OTHER';

-- Existing attachments are labelled 其他 / OTHER (safe backfill default).
UPDATE "Attachment" SET "ledgerKind" = 'OTHER' WHERE "ledgerKind" IS NULL;

CREATE INDEX IF NOT EXISTS "Attachment_recordId_ledgerKind_idx"
  ON "Attachment"("recordId", "ledgerKind");
