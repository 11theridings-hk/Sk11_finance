-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN "scheduleItemId" TEXT;
ALTER TABLE "Attachment" ADD COLUMN "sourceName" TEXT;

-- CreateIndex
CREATE INDEX "Attachment_scheduleItemId_idx" ON "Attachment"("scheduleItemId");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_scheduleItemId_fkey" FOREIGN KEY ("scheduleItemId") REFERENCES "ScheduleItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
