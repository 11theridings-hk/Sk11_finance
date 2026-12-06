-- Light Document model for Entity Hub file library (Sprint C / T4)
DO $$ BEGIN
  CREATE TYPE "DocumentKind" AS ENUM ('AUDIT', 'GOV', 'ADMIN', 'LICENSE', 'CONTRACT_COPY', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "Document" (
  "id" TEXT NOT NULL,
  "title" TEXT,
  "docKind" "DocumentKind" NOT NULL DEFAULT 'OTHER',
  "categoryId" TEXT NOT NULL,
  "fileUrl" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "note" TEXT,
  "effectiveTo" TIMESTAMP(3),
  "contractId" TEXT,
  "uploaderId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Document_categoryId_docKind_idx" ON "Document"("categoryId", "docKind");
CREATE INDEX IF NOT EXISTS "Document_uploaderId_idx" ON "Document"("uploaderId");
CREATE INDEX IF NOT EXISTS "Document_contractId_idx" ON "Document"("contractId");

DO $$ BEGIN
  ALTER TABLE "Document" ADD CONSTRAINT "Document_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "Document" ADD CONSTRAINT "Document_uploaderId_fkey"
    FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "Document" ADD CONSTRAINT "Document_contractId_fkey"
    FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
