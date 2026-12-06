-- Light Contact directory for Entity Hub (Sprint C / T5)
DO $$ BEGIN
  CREATE TYPE "ContactRoleKind" AS ENUM ('AUDITOR', 'LAW_FIRM', 'MAINTENANCE', 'LICENSE_AGENT', 'VENDOR', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "Contact" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "org" TEXT,
  "roleKind" "ContactRoleKind" NOT NULL DEFAULT 'OTHER',
  "phone" TEXT,
  "email" TEXT,
  "note" TEXT,
  "categoryId" TEXT NOT NULL,
  "contractId" TEXT,
  "creatorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Contact_categoryId_roleKind_idx" ON "Contact"("categoryId", "roleKind");
CREATE INDEX IF NOT EXISTS "Contact_creatorId_idx" ON "Contact"("creatorId");
CREATE INDEX IF NOT EXISTS "Contact_contractId_idx" ON "Contact"("contractId");

DO $$ BEGIN
  ALTER TABLE "Contact" ADD CONSTRAINT "Contact_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "Contact" ADD CONSTRAINT "Contact_creatorId_fkey"
    FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "Contact" ADD CONSTRAINT "Contact_contractId_fkey"
    FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
