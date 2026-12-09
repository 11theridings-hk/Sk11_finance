-- Short WhatsApp dialog context for multi-turn intent mapping (TTL).
CREATE TABLE "WhatsAppDialogContext" (
    "address" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "turnsJson" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppDialogContext_pkey" PRIMARY KEY ("address")
);

CREATE INDEX "WhatsAppDialogContext_userId_idx" ON "WhatsAppDialogContext"("userId");
CREATE INDEX "WhatsAppDialogContext_expiresAt_idx" ON "WhatsAppDialogContext"("expiresAt");
