import prisma from '@/lib/prisma'
import { getWhatsAppAllowedPhones } from './allowlist'
import { getWhatsAppConfig } from './config'
import {
  getProjectRouting,
  isWhatappbotGatewayConfigured,
  putProjectRouting,
  type PutProjectRoutingResult,
  type RoutingGroup,
} from './gatewayClient'
import { WHATSAPP_REMINDER_GROUPS_KEY, parseReminderGroupsJson } from './groups'
import {
  excludeConflictingGroups,
  formatSkippedGroupsWarning,
  type SkippedRoutingGroup,
} from './routingConflict'

export type { SkippedRoutingGroup }
export { excludeConflictingGroups } from './routingConflict'

export type RoutingSyncResult = {
  ok: boolean
  skipped?: boolean
  error?: string
  /** Partial success: phones (and non-conflicting groups) synced; some groups skipped. */
  warning?: string
  skippedGroups?: SkippedRoutingGroup[]
}

function isRoutingConflict(put: PutProjectRoutingResult): put is Extract<
  PutProjectRoutingResult,
  { ok: false }
> {
  if (put.ok) return false
  if (put.status === 409) return true
  return put.error.includes('routing_conflict')
}

/**
 * Publish SK11 allowlist + reminder groups to Whatappbot `PUT /v1/routing`.
 * A side SK11 has not configured is left as the gateway currently has it,
 * so an empty local default cannot wipe the cloud whitelist.
 * If neither side is configured in SK11, this does not PUT.
 *
 * On group `routing_conflict` (409), retries without the conflicting group JIDs
 * so phone allowlist still lands. Never steals a group from another project.
 */
export async function syncWhatappbotRouting(): Promise<RoutingSyncResult> {
  const config = getWhatsAppConfig()
  if (!isWhatappbotGatewayConfigured(config) || config.provider !== 'gateway') {
    return { ok: true, skipped: true }
  }

  let groupsConfigured = false
  let localGroups: RoutingGroup[] = []
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: WHATSAPP_REMINDER_GROUPS_KEY },
    })
    if (row) {
      groupsConfigured = true
      localGroups = parseReminderGroupsJson(row.value).map((g) => ({
        jid: g.jid,
        label: g.name,
        enabled: true,
      }))
    }
  } catch {
    groupsConfigured = false
  }

  const allow = await getWhatsAppAllowedPhones()
  const phonesConfigured = allow.source !== 'none'
  if (!phonesConfigured && !groupsConfigured) {
    return { ok: true, skipped: true }
  }

  let allowedPhones = allow.phones
  let groups = localGroups
  if (!phonesConfigured || !groupsConfigured) {
    const current = await getProjectRouting()
    if (!current.ok) {
      return { ok: false, error: current.error }
    }
    if (!phonesConfigured) allowedPhones = current.routing.allowedPhones || []
    if (!groupsConfigured) {
      groups = (current.routing.groups || [])
        .filter((g) => g.enabled !== false && g.jid)
        .map((g) => ({ jid: g.jid, label: g.label, enabled: true }))
    }
  }

  const put = await putProjectRouting({ allowedPhones, groups })
  if (put.ok) return { ok: true }

  if (!isRoutingConflict(put) || groups.length === 0) {
    return { ok: false, error: put.error }
  }

  const { kept, skipped } = excludeConflictingGroups(groups, put.conflicts)
  // No-op guard: same payload would fail again.
  if (kept.length === groups.length) {
    return { ok: false, error: put.error }
  }

  const retry = await putProjectRouting({ allowedPhones, groups: kept })
  if (!retry.ok) {
    return { ok: false, error: retry.error }
  }

  return {
    ok: true,
    warning: formatSkippedGroupsWarning(skipped),
    skippedGroups: skipped,
  }
}
