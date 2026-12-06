export const CATEGORY_NODE_ROLES = [
  'COMPANY',
  'PERSON',
  'PROPERTY',
  'EQUIPMENT',
  'VEHICLE',
  'YACHT',
  'LEDGER',
] as const

export type CategoryNodeRole = (typeof CATEGORY_NODE_ROLES)[number]

/** Roles that appear in Entity Hub (not ledger/subject nodes). */
export const ENTITY_NODE_ROLES = [
  'COMPANY',
  'PERSON',
  'PROPERTY',
  'EQUIPMENT',
  'VEHICLE',
  'YACHT',
] as const satisfies readonly CategoryNodeRole[]

/** Owner-like roles that may parent asset nodes. */
export const OWNER_NODE_ROLES = [
  'COMPANY',
  'PERSON',
] as const satisfies readonly CategoryNodeRole[]

/** Asset-like roles that may sit under a COMPANY or PERSON parent. */
export const ASSET_NODE_ROLES = [
  'PROPERTY',
  'VEHICLE',
  'YACHT',
] as const satisfies readonly CategoryNodeRole[]

/** Valid parents for EQUIPMENT (property first; owners also allowed). */
export const EQUIPMENT_HOST_ROLES = [
  'PROPERTY',
  'COMPANY',
  'PERSON',
] as const satisfies readonly CategoryNodeRole[]

export function isCategoryNodeRole(value: unknown): value is CategoryNodeRole {
  return typeof value === 'string' && (CATEGORY_NODE_ROLES as readonly string[]).includes(value)
}

export function normalizeCategoryNodeRole(value?: string | null): CategoryNodeRole {
  return isCategoryNodeRole(value) ? value : 'LEDGER'
}

export function isEntityNodeRole(role: CategoryNodeRole) {
  return (ENTITY_NODE_ROLES as readonly string[]).includes(role)
}

export function isOwnerNodeRole(role: CategoryNodeRole) {
  return (OWNER_NODE_ROLES as readonly string[]).includes(role)
}

export function isAssetNodeRole(role: CategoryNodeRole) {
  return (ASSET_NODE_ROLES as readonly string[]).includes(role)
}

export function isEquipmentHostRole(role: CategoryNodeRole) {
  return (EQUIPMENT_HOST_ROLES as readonly string[]).includes(role)
}
