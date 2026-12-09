-- Phase 2: roles, company profile, quote templates, installments, contact fields

-- UserRole: STAFF -> UPDATER, add FINANCE / QUOTER
CREATE TYPE "UserRole_new" AS ENUM ('ADMIN', 'FINANCE', 'QUOTER', 'UPDATER');
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" TYPE "UserRole_new" USING (
  CASE
    WHEN "role"::text = 'ADMIN' THEN 'ADMIN'::"UserRole_new"
    WHEN "role"::text = 'STAFF' THEN 'UPDATER'::"UserRole_new"
    ELSE 'UPDATER'::"UserRole_new"
  END
);
DROP TYPE "UserRole";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'UPDATER'::"UserRole";

-- Customer / contact enrichment
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "companyName" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "taxId" TEXT;
CREATE INDEX IF NOT EXISTS "Customer_companyName_idx" ON "Customer"("companyName");
CREATE INDEX IF NOT EXISTS "Customer_name_idx" ON "Customer"("name");

-- Company profile singleton
CREATE TABLE IF NOT EXISTS "CompanyProfile" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "companyName" TEXT NOT NULL DEFAULT '',
    "tagline" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "bankInfo" TEXT,
    "defaultTerms" TEXT,
    "logoDataUrl" TEXT,
    "watermarkDataUrl" TEXT,
    "footerText" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompanyProfile_pkey" PRIMARY KEY ("id")
);

-- Quote templates
CREATE TABLE IF NOT EXISTS "QuoteTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "terms" TEXT,
    "paymentMethod" TEXT,
    "notes" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuoteTemplate_pkey" PRIMARY KEY ("id")
);

-- Quote extra fields
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "terms" TEXT;
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT;
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "templateId" TEXT;

-- Quote installments
CREATE TABLE IF NOT EXISTS "QuoteInstallment" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "label" TEXT NOT NULL,
    "percent" DOUBLE PRECISION NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "QuoteInstallment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "QuoteInstallment_quoteId_idx" ON "QuoteInstallment"("quoteId");

ALTER TABLE "QuoteInstallment" DROP CONSTRAINT IF EXISTS "QuoteInstallment_quoteId_fkey";
ALTER TABLE "QuoteInstallment"
  ADD CONSTRAINT "QuoteInstallment_quoteId_fkey"
  FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
