-- CreateEnum
CREATE TYPE "EntityStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "Entity" (
    "id" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "status" "EntityStatus" NOT NULL DEFAULT 'ACTIVE',
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Entity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityCategoryBinding" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "ledgerType" "LedgerType" NOT NULL,
    "l1Name" TEXT NOT NULL,
    "l1Key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EntityCategoryBinding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Entity_status_name_idx" ON "Entity"("status", "name");

-- CreateIndex
CREATE INDEX "Entity_code_idx" ON "Entity"("code");

-- CreateIndex
CREATE INDEX "EntityCategoryBinding_entityId_idx" ON "EntityCategoryBinding"("entityId");

-- CreateIndex
CREATE INDEX "EntityCategoryBinding_l1Key_idx" ON "EntityCategoryBinding"("l1Key");

-- CreateIndex
CREATE UNIQUE INDEX "EntityCategoryBinding_ledgerType_l1Name_key" ON "EntityCategoryBinding"("ledgerType", "l1Name");

-- CreateIndex
CREATE UNIQUE INDEX "EntityCategoryBinding_entityId_ledgerType_key" ON "EntityCategoryBinding"("entityId", "ledgerType");

-- AddForeignKey
ALTER TABLE "Entity" ADD CONSTRAINT "Entity_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityCategoryBinding" ADD CONSTRAINT "EntityCategoryBinding_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed catalog module `entities` as disabled when entitlements already exist (sellable add-on).
INSERT INTO "ModuleEntitlement" ("id", "moduleId", "enabled", "note", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'entities', false, '自動補齊（預設關閉，售賣後於 Super 開通）', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "ModuleEntitlement" LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM "ModuleEntitlement" WHERE "moduleId" = 'entities');
