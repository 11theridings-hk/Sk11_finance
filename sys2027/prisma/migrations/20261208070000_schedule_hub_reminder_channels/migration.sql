-- CreateEnum
CREATE TYPE "ReminderChannel" AS ENUM ('WHATSAPP', 'EMAIL');

-- AlterTable
ALTER TABLE "NotificationRule" ADD COLUMN "channel" "ReminderChannel" NOT NULL DEFAULT 'WHATSAPP';

-- AlterTable
ALTER TABLE "ReminderDispatchLog" ADD COLUMN "channel" "ReminderChannel" NOT NULL DEFAULT 'WHATSAPP';
ALTER TABLE "ReminderDispatchLog" ADD COLUMN "provider" TEXT;
ALTER TABLE "ReminderDispatchLog" ADD COLUMN "scheduleItemId" TEXT;

-- CreateIndex
CREATE INDEX "NotificationRule_eventType_enabled_idx" ON "NotificationRule"("eventType", "enabled");

-- CreateIndex
CREATE INDEX "ReminderDispatchLog_scheduleItemId_idx" ON "ReminderDispatchLog"("scheduleItemId");

-- CreateIndex
CREATE INDEX "ReminderDispatchLog_channel_createdAt_idx" ON "ReminderDispatchLog"("channel", "createdAt");
