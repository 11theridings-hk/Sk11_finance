import { getProjectRouting, isWhatappbotGatewayConfigured } from './gatewayClient'
import { normalizeGroupJid } from './groups'

export type GatewayGroupInfo = {
  id: string
  name: string
}

export type FetchGatewayGroupsResult = {
  ok: boolean
  groups: GatewayGroupInfo[]
  error?: string
  /** 閘道是否已配置（可嘗試呼叫） */
  gatewayConfigured: boolean
}

/**
 * 讀 Whatappbot 專案路由裡已登記的群組：`GET /v1/routing`。
 * 閘道沒有「列出手機上全部群組」的 API；未登記的群組請手動輸入 JID。
 */
export async function fetchGatewayWhatsAppGroups(): Promise<FetchGatewayGroupsResult> {
  const gatewayConfigured = isWhatappbotGatewayConfigured()

  if (!gatewayConfigured) {
    return {
      ok: false,
      groups: [],
      gatewayConfigured: false,
      error: '未設定 WA_GATEWAY_BASE_URL（或 WHATSAPP_GATEWAY_URL）與 WA_PROJECT_TOKEN',
    }
  }

  const routing = await getProjectRouting()
  if (!routing.ok) {
    return {
      ok: false,
      groups: [],
      gatewayConfigured: true,
      error: routing.error,
    }
  }

  const seen = new Set<string>()
  const groups: GatewayGroupInfo[] = []
  for (const item of routing.routing.groups || []) {
    if (item.enabled === false) continue
    const id = normalizeGroupJid(item.jid)
    if (!id || seen.has(id)) continue
    seen.add(id)
    groups.push({ id, name: (item.label || '').trim() || id })
  }
  return { ok: true, groups, gatewayConfigured: true }
}
