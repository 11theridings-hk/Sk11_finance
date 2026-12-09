-- Move work date / location from QuoteLine to Quote; drop per-line workNotes.

ALTER TABLE "Quote" ADD COLUMN "workDate" TIMESTAMP(3);
ALTER TABLE "Quote" ADD COLUMN "location" TEXT;

-- Prefer earliest dated line; else first non-empty location.
UPDATE "Quote" q
SET
  "workDate" = sub."workDate",
  "location" = COALESCE(q."location", sub."location")
FROM (
  SELECT DISTINCT ON ("quoteId")
    "quoteId",
    "workDate",
    "location"
  FROM "QuoteLine"
  WHERE "workDate" IS NOT NULL OR ("location" IS NOT NULL AND BTRIM("location") <> '')
  ORDER BY "quoteId", ("workDate" IS NULL), "workDate" ASC NULLS LAST, "sortOrder" ASC
) AS sub
WHERE q."id" = sub."quoteId";

DROP INDEX IF EXISTS "QuoteLine_workDate_idx";
ALTER TABLE "QuoteLine" DROP COLUMN IF EXISTS "workDate";
ALTER TABLE "QuoteLine" DROP COLUMN IF EXISTS "location";
ALTER TABLE "QuoteLine" DROP COLUMN IF EXISTS "workNotes";

CREATE INDEX "Quote_workDate_idx" ON "Quote"("workDate");
