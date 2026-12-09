-- AlterTable
ALTER TABLE "CompanyProfile" ADD COLUMN "defaultChangeOrderTerms" TEXT;

-- AlterTable
ALTER TABLE "ChangeOrder" ADD COLUMN "terms" TEXT;
ALTER TABLE "ChangeOrder" ADD COLUMN "remarks" TEXT;
