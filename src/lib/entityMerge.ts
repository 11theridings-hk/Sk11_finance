import type { CategoryNodeRole } from '@/lib/categoryNodeRole'

/** Normalize display names for income/expense entity pairing. */
export function normalizeEntityDisplayName(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en')
}

/** Stable merge key: nodeRole + normalized display name. */
export function entityMergeKey(name: string, nodeRole: string): string {
  return `${nodeRole}::${normalizeEntityDisplayName(name)}`
}

type CanonicalCandidate = {
  id: string
  createdAt: Date | string
}

/** Prefer earliest createdAt, then lexicographic id. */
export function pickCanonicalEntityId(items: CanonicalCandidate[]): string {
  if (items.length === 0) {
    throw new Error('pickCanonicalEntityId requires at least one item')
  }
  return [...items].sort((a, b) => {
    const ta = new Date(a.createdAt).getTime()
    const tb = new Date(b.createdAt).getTime()
    if (ta !== tb) return ta - tb
    return a.id.localeCompare(b.id)
  })[0].id
}

export type EntityMergeGroupItem = {
  id: string
  name: string
  nodeRole: CategoryNodeRole
  createdAt: Date | string
}

/**
 * Collapse entities that share display name + nodeRole into one logical entry.
 * Returns groups with a chosen canonical id and all merged category ids.
 */
export function groupEntitiesByNameRole<T extends EntityMergeGroupItem>(
  entities: T[],
): Array<{
  key: string
  canonicalId: string
  mergedIds: string[]
  items: T[]
}> {
  const buckets = new Map<string, T[]>()
  for (const entity of entities) {
    const key = entityMergeKey(entity.name, entity.nodeRole)
    const bucket = buckets.get(key)
    if (bucket) bucket.push(entity)
    else buckets.set(key, [entity])
  }

  return [...buckets.entries()].map(([key, items]) => {
    const canonicalId = pickCanonicalEntityId(items)
    const mergedIds = [...new Set(items.map((item) => item.id))].sort((a, b) =>
      a.localeCompare(b),
    )
    return { key, canonicalId, mergedIds, items }
  })
}
