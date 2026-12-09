-- AlterTable
ALTER TABLE "CompanyProfile" ADD COLUMN "defaultPaymentNoticeTerms" TEXT;
ALTER TABLE "CompanyProfile" ADD COLUMN "paymentNoticeWorkingDays" INTEGER NOT NULL DEFAULT 7;
