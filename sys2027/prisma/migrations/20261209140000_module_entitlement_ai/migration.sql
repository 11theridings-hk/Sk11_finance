-- Ensure new catalog module `ai` exists when entitlements were already seeded.
-- Missing row would otherwise make isModuleActive('ai') false and break OCR.
INSERT INTO "ModuleEntitlement" ("id", "moduleId", "enabled", "note", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'ai', true, '自動補齊（全開）', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "ModuleEntitlement" LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM "ModuleEntitlement" WHERE "moduleId" = 'ai');
