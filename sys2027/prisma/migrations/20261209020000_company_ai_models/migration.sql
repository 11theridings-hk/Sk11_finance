-- Optional AI model overrides on company profile (API key remains in env).
ALTER TABLE "CompanyProfile"
ADD COLUMN IF NOT EXISTS "aiTextModel" TEXT,
ADD COLUMN IF NOT EXISTS "aiVisionModel" TEXT;
