export const CATEGORY_NODE_ROLES = ['COMPANY', 'PROPERTY', 'LEDGER'] as const

export type CategoryNodeRole = (typeof CATEGORY_NODE_ROLES)[number]

export function isCategoryNodeRole(value: unknown): value is CategoryNodeRole {
  return typeof value === 'string' && (CATEGORY_NODE_ROLES as readonly string[]).includes(value)
}

export function normalizeCategoryNodeRole(value?: string | null): CategoryNodeRole {
  return isCategoryNodeRole(value) ? value : 'LEDGER'
}

export function isEntityNodeRole(role: CategoryNodeRole) {
  return role === 'COMPANY' || role === 'PROPERTY'
}
