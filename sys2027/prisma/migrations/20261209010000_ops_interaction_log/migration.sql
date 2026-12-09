-- Ops interaction telemetry + weekly review reports (ADMIN UX review).

CREATE TYPE "OpsChannel" AS ENUM ('WEB', 'WHATSAPP', 'CRON', 'SYSTEM');
CREATE TYPE "OpsOutcome" AS ENUM ('OK', 'NEED_INFO', 'FORBIDDEN', 'FAILED', 'CANCELLED', 'UNKNOWN');
CREATE TYPE "OpsReviewStatus" AS ENUM ('DRAFT', 'PUBLISHED');

CREATE TABLE "OpsInteractionLog" (
    "id" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorUserId" TEXT,
    "channel" "OpsChannel" NOT NULL,
    "kind" TEXT NOT NULL,
    "outcome" "OpsOutcome" NOT NULL,
    "intent" TEXT,
    "path" TEXT,
    "narrative" TEXT NOT NULL,
    "metrics" JSONB,
    "refType" TEXT,
    "refId" TEXT,

    CONSTRAINT "OpsInteractionLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OpsReviewReport" (
    "id" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "status" "OpsReviewStatus" NOT NULL DEFAULT 'DRAFT',
    "statsJson" JSONB NOT NULL,
    "reportMd" TEXT,
    "recommendationsJson" JSONB,
    "model" TEXT,
    "promptVersion" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpsReviewReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OpsInteractionLog_occurredAt_idx" ON "OpsInteractionLog"("occurredAt");
CREATE INDEX "OpsInteractionLog_channel_occurredAt_idx" ON "OpsInteractionLog"("channel", "occurredAt");
CREATE INDEX "OpsInteractionLog_kind_occurredAt_idx" ON "OpsInteractionLog"("kind", "occurredAt");
CREATE INDEX "OpsInteractionLog_actorUserId_occurredAt_idx" ON "OpsInteractionLog"("actorUserId", "occurredAt");
CREATE INDEX "OpsInteractionLog_outcome_occurredAt_idx" ON "OpsInteractionLog"("outcome", "occurredAt");
CREATE INDEX "OpsReviewReport_periodStart_periodEnd_idx" ON "OpsReviewReport"("periodStart", "periodEnd");
CREATE INDEX "OpsReviewReport_generatedAt_idx" ON "OpsReviewReport"("generatedAt");

ALTER TABLE "OpsInteractionLog" ADD CONSTRAINT "OpsInteractionLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
