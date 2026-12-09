-- AlterTable
ALTER TABLE "InboundWhatsAppEvent" ADD COLUMN "processedAt" TIMESTAMP(3);
ALTER TABLE "InboundWhatsAppEvent" ADD COLUMN "processError" TEXT;

-- CreateTable
CREATE TABLE "WhatsAppPendingAction" (
    "id" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "intent" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "previewText" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppPendingAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppPendingAction_address_key" ON "WhatsAppPendingAction"("address");

-- CreateIndex
CREATE INDEX "WhatsAppPendingAction_userId_idx" ON "WhatsAppPendingAction"("userId");

-- CreateIndex
CREATE INDEX "WhatsAppPendingAction_expiresAt_idx" ON "WhatsAppPendingAction"("expiresAt");
