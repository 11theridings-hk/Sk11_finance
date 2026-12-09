export {
  MODULE_CATALOG,
  MODULE_IDS,
  isModuleId,
  moduleForNavHref,
  moduleForPath,
  moduleLabel,
  type ModuleDefinition,
  type ModuleId,
} from './catalog'
export {
  ModuleDisabledError,
  ensureEntitlementRowsSeeded,
  getActiveModuleIds,
  invalidateModuleEntitlementCache,
  isModuleActive,
  listEntitlements,
  requireModule,
  type EntitlementRow,
} from './entitlements'
export { assertModulePage, isModulePageOpen, requirePlatformAdmin } from './guard'
