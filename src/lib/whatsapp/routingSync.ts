import prisma from '@/lib/prisma'
import { getWhatsAppAllowedPhones } from './allowlist'
import { getWhatsAppConfig } from './config'
import {
  getProjectRouting,
  isWhatappbotGatewayConfigured,
  putProjectRouting,
  type RoutingGroup,
} from './gatewayClient'
import { WHATSAPP_REMINDER_GROUPS_KEY, parseReminderGroupsJson } from './groups'

export type RoutingSyncResult = {
  ok: boolean
  skipped?: boolean
  error?: string
}

/**
 * Publish SK11 allowlist + reminder groups to Whatappbot `PUT /v1/routing`.
 * A side SK11 has not configured is left as the gateway currently has it,
 * so an empty local default cannot wipe the cloud whitelist.
 * If neither side is configured in SK11, this does not PUT.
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
  if (!put.ok) return { ok: false, error: put.error }
  return { ok: true }
}
