-- AlterTable
ALTER TABLE "User" ADD COLUMN "isPlatformAdmin" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ModuleEntitlement" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "note" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModuleEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuleEntitlementAudit" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "note" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModuleEntitlementAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ModuleEntitlement_moduleId_key" ON "ModuleEntitlement"("moduleId");

-- CreateIndex
CREATE INDEX "ModuleEntitlement_enabled_endsAt_idx" ON "ModuleEntitlement"("enabled", "endsAt");

-- CreateIndex
CREATE INDEX "ModuleEntitlementAudit_moduleId_createdAt_idx" ON "ModuleEntitlementAudit"("moduleId", "createdAt");

-- CreateIndex
CREATE INDEX "ModuleEntitlementAudit_createdAt_idx" ON "ModuleEntitlementAudit"("createdAt");

-- AddForeignKey
ALTER TABLE "ModuleEntitlement" ADD CONSTRAINT "ModuleEntitlement_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuleEntitlementAudit" ADD CONSTRAINT "ModuleEntitlementAudit_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed: explicit full open (no expiry) so behaviour matches pre-entitlement deployments.
INSERT INTO "ModuleEntitlement" ("id", "moduleId", "enabled", "startsAt", "endsAt", "note", "updatedById", "createdAt", "updatedAt")
VALUES
  ('00000000-0000-4000-8000-000000000001', 'finance', true, NULL, NULL, '初始全開（遷移 seed）', NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000002', 'quotes-ops', true, NULL, NULL, '初始全開（遷移 seed）', NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000003', 'whatsapp', true, NULL, NULL, '初始全開（遷移 seed）', NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
