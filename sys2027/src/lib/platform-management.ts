import { createHash, timingSafeEqual } from 'crypto'
import { listEntitlements } from '@/lib/modules/entitlements'
import { MODULE_CATALOG } from '@/lib/modules/catalog'

/** Machine-to-machine token for future control plane. Unset = API disabled. */
export function getInstanceManagementToken() {
  return String(process.env.INSTANCE_MANAGEMENT_TOKEN || '').trim()
}

export function isInstanceManagementApiEnabled() {
  return getInstanceManagementToken().length >= 16
}

function safeEqualString(a: string, b: string) {
  const ha = createHash('sha256').update(a, 'utf8').digest()
  const hb = createHash('sha256').update(b, 'utf8').digest()
  return timingSafeEqual(ha, hb)
}

export function verifyInstanceManagementRequest(authHeader: string | null) {
  if (!isInstanceManagementApiEnabled()) {
    return { ok: false as const, status: 503 as const, error: 'management_api_disabled' }
  }
  const expected = getInstanceManagementToken()
  const raw = String(authHeader || '')
  const provided = raw.toLowerCase().startsWith('bearer ')
    ? raw.slice(7).trim()
    : raw.trim()
  if (!provided || !safeEqualString(provided, expected)) {
    return { ok: false as const, status: 401 as const, error: 'unauthorized' }
  }
  return { ok: true as const }
}

export async function buildEntitlementsPayload() {
  const rows = await listEntitlements()
  const now = Date.now()
  return {
    catalog: MODULE_CATALOG,
    entitlements: rows.map((row) => {
      const active =
        row.enabled &&
        (!row.startsAt || row.startsAt.getTime() <= now) &&
        (!row.endsAt || row.endsAt.getTime() > now)
      return {
        moduleId: row.moduleId,
        enabled: row.enabled,
        startsAt: row.startsAt?.toISOString() ?? null,
        endsAt: row.endsAt?.toISOString() ?? null,
        note: row.note,
        updatedAt: row.updatedAt.toISOString(),
        active,
      }
    }),
  }
}
