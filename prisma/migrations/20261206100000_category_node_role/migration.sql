-- Category Hub taxonomy: COMPANY | PROPERTY | LEDGER (default)
DO $$ BEGIN
  CREATE TYPE "CategoryNodeRole" AS ENUM ('COMPANY', 'PROPERTY', 'LEDGER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "nodeRole" "CategoryNodeRole" NOT NULL DEFAULT 'LEDGER';
