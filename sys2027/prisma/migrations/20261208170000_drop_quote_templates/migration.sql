-- Remove quote templates (document generation will be a separate plugin later).
ALTER TABLE "Quote" DROP COLUMN IF EXISTS "templateId";
DROP TABLE IF EXISTS "QuoteTemplate";
