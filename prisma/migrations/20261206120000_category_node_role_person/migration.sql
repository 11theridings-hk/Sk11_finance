-- Allow person owners and equipment in Category Hub taxonomy
DO $$ BEGIN
  ALTER TYPE "CategoryNodeRole" ADD VALUE 'PERSON';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TYPE "CategoryNodeRole" ADD VALUE 'EQUIPMENT';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
