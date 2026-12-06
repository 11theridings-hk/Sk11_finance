-- Allow person owners in Category Hub taxonomy (PERSON)
DO $$ BEGIN
  ALTER TYPE "CategoryNodeRole" ADD VALUE 'PERSON';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
