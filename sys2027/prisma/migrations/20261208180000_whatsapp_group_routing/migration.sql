-- WhatsApp ops routing: project group with company default fallback.
ALTER TABLE "CompanyProfile"
ADD COLUMN IF NOT EXISTS "whatsappDefaultGroupJid" TEXT;

ALTER TABLE "Project"
ADD COLUMN IF NOT EXISTS "whatsappGroupJid" TEXT;
