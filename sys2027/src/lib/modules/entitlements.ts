import { prisma } from '@/lib/prisma'
import {
  MODULE_CATALOG,
  MODULE_IDS,
  type ModuleId,
  isModuleId,
  moduleLabel,
} from '@/lib/modules/catalog'

export type EntitlementRow = {
  moduleId: ModuleId
  enabled: boolean
  startsAt: Date | null
  endsAt: Date | null
  note: string | null
  updatedAt: Date
}

type CacheState = {
  loadedAt: number
  /** null = compat mode (no rows) → all active */
  rows: Map<string, EntitlementRow> | null
}

const CACHE_TTL_MS = 5_000
let cache: CacheState | null = null

export function invalidateModuleEntitlementCache() {
  cache = null
}

function rowActive(row: EntitlementRow, now: Date) {
  if (!row.enabled) return false
  if (row.startsAt && now < row.startsAt) return false
  if (row.endsAt && now >= row.endsAt) return false
  return true
}

async function loadRows(): Promise<CacheState> {
  try {
    const list = await prisma.moduleEntitlement.findMany()
    if (!list.length) {
      return { loadedAt: Date.now(), rows: null }
    }
    const map = new Map<string, EntitlementRow>()
    for (const row of list) {
      if (!isModuleId(row.moduleId)) continue
      map.set(row.moduleId, {
        moduleId: row.moduleId,
        enabled: row.enabled,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        note: row.note,
        updatedAt: row.updatedAt,
      })
    }
    return { loadedAt: Date.now(), rows: map }
  } catch {
    // Table missing before migration → treat as full open.
    return { loadedAt: Date.now(), rows: null }
  }
}

async function getCache(): Promise<CacheState> {
  if (cache && Date.now() - cache.loadedAt < CACHE_TTL_MS) return cache
  cache = await loadRows()
  return cache
}

/** True when module is active for this instance. Empty table = all open (compat). */
export async function isModuleActive(moduleId: ModuleId, now = new Date()) {
  const state = await getCache()
  if (!state.rows) return true
  const row = state.rows.get(moduleId)
  if (!row) return false
  return rowActive(row, now)
}

export async function getActiveModuleIds(now = new Date()): Promise<Set<ModuleId>> {
  const state = await getCache()
  if (!state.rows) return new Set(MODULE_IDS)
  const active = new Set<ModuleId>()
  for (const id of MODULE_IDS) {
    const row = state.rows.get(id)
    if (row && rowActive(row, now)) active.add(id)
  }
  return active
}

export async function listEntitlements(): Promise<EntitlementRow[]> {
  invalidateModuleEntitlementCache()
  const state = await getCache()
  if (!state.rows) {
    return MODULE_IDS.map((moduleId) => ({
      moduleId,
      enabled: true,
      startsAt: null,
      endsAt: null,
      note: null,
      updatedAt: new Date(0),
    }))
  }
  return MODULE_IDS.map((moduleId) => {
    const row = state.rows!.get(moduleId)
    return (
      row || {
        moduleId,
        enabled: false,
        startsAt: null,
        endsAt: null,
        note: null,
        updatedAt: new Date(0),
      }
    )
  })
}

/** Insert missing catalog rows as enabled (idempotent). */
export async function ensureEntitlementRowsSeeded(actorId?: string | null) {
  for (const def of MODULE_CATALOG) {
    const existing = await prisma.moduleEntitlement.findUnique({
      where: { moduleId: def.id },
    })
    if (existing) continue
    const enabled = def.seedEnabled !== false
    await prisma.moduleEntitlement.create({
      data: {
        moduleId: def.id,
        enabled,
        note: enabled ? '自動補齊（全開）' : '自動補齊（預設關閉）',
        updatedById: actorId || null,
      },
    })
  }
  invalidateModuleEntitlementCache()
}

export class ModuleDisabledError extends Error {
  moduleId: ModuleId
  constructor(moduleId: ModuleId) {
    super(`「${moduleLabel(moduleId)}」板塊尚未開通或已到期`)
    this.name = 'ModuleDisabledError'
    this.moduleId = moduleId
  }
}

export async function requireModule(moduleId: ModuleId) {
  if (!(await isModuleActive(moduleId))) {
    throw new ModuleDisabledError(moduleId)
  }
}
