-- Category Hub taxonomy: COMPANY | PROPERTY | VEHICLE | YACHT | LEDGER (default)
DO $$ BEGIN
  CREATE TYPE "CategoryNodeRole" AS ENUM ('COMPANY', 'PROPERTY', 'VEHICLE', 'YACHT', 'LEDGER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Upgrade path if an earlier 3-value enum already exists
DO $$ BEGIN
  ALTER TYPE "CategoryNodeRole" ADD VALUE 'VEHICLE';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TYPE "CategoryNodeRole" ADD VALUE 'YACHT';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "nodeRole" "CategoryNodeRole" NOT NULL DEFAULT 'LEDGER';
