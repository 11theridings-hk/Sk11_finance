-- Per-stage company owner / contact person (quote → order → project)

ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "ownerId" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "ownerId" TEXT;
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "ownerId" TEXT;

-- Backfill quote owner from creator when missing
UPDATE "Quote" SET "ownerId" = "createdById" WHERE "ownerId" IS NULL;

CREATE INDEX IF NOT EXISTS "Quote_ownerId_idx" ON "Quote"("ownerId");
CREATE INDEX IF NOT EXISTS "Order_ownerId_idx" ON "Order"("ownerId");
CREATE INDEX IF NOT EXISTS "Project_ownerId_idx" ON "Project"("ownerId");

ALTER TABLE "Quote" DROP CONSTRAINT IF EXISTS "Quote_ownerId_fkey";
ALTER TABLE "Quote"
  ADD CONSTRAINT "Quote_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Order" DROP CONSTRAINT IF EXISTS "Order_ownerId_fkey";
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Project" DROP CONSTRAINT IF EXISTS "Project_ownerId_fkey";
ALTER TABLE "Project"
  ADD CONSTRAINT "Project_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
