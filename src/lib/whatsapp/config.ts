/**
 * WhatsApp 設定：gateway 為 Whatappbot 雲端閘道（ws21223344），cloud 為 Meta Cloud API。
 * Meta 相關程式保留；審批通過後可將 WHATSAPP_PROVIDER=cloud。
 * 舊 WS-BOT 的 WHATSAPP_BRIDGE_SECRET 只留給已停用的 /api/internal/whatsapp/inbound。
 */

export type WhatsAppProvider = 'gateway' | 'cloud' | 'none'

export type WhatsAppConfig = {
  provider: WhatsAppProvider
  verifyToken: string
  accessToken: string
  phoneNumberId: string
  appSecret: string
  apiVersion: string
  /**
   * 環境變數 WHATSAPP_ALLOWED_PHONES 的同步快照（僅供參考）。
   * 實際入站白名單請用 allowlist.ts（優先 SystemSetting／管理後台）。
   */
  allowedPhones: Set<string> | null
  /** Retired WS-BOT callback secret. Not the Whatappbot project token. */
  bridgeSecret: string
  /** Whatappbot cloud gateway origin, no trailing slash. */
  gatewayUrl: string
  /** Bearer token for project APIs (`POST /v1/messages`, `PUT /v1/routing`). */
  projectToken: string
  /** Expected inbound `projectId`. Empty skips the check. */
  projectId: string
  /** HMAC secret for `x-wa-signature` on `/api/webhooks/whatappbot`. */
  inboundWebhookSecret: string
}

function parsePhoneList(raw: string | undefined): Set<string> | null {
  if (!raw || !raw.trim()) return null
  const set = new Set(
    raw
      .split(/[,;\s]+/)
      .map((s) => s.replace(/\D/g, ''))
      .filter(Boolean),
  )
  return set.size > 0 ? set : null
}

function isCloudOutboundReady(accessToken: string, phoneNumberId: string) {
  return Boolean(accessToken && phoneNumberId)
}

function envFirst(names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return ''
}

function isGatewayOutboundReady(gatewayUrl: string, projectToken: string) {
  return Boolean(gatewayUrl && projectToken)
}

/**
 * 讀取 WhatsApp 相關環境變數。
 * provider：WHATSAPP_PROVIDER=gateway|cloud|auto（預設 auto）
 * auto：有 Whatappbot URL + WA_PROJECT_TOKEN → gateway；否則有 Meta token → cloud；否則 none
 *
 * 閘道 URL：WA_GATEWAY_BASE_URL，未設時沿用 WHATSAPP_GATEWAY_URL（值須改為雲端閘道，不是舊 tunnel）。
 * WA_PROJECT_TOKEN 與 WA_INBOUND_WEBHOOK_SECRET 不接受舊的 WHATSAPP_BRIDGE_SECRET。
 */
export function getWhatsAppConfig(): WhatsAppConfig {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || ''
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || ''
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || ''
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || ''
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0'
  const bridgeSecret = process.env.WHATSAPP_BRIDGE_SECRET?.trim() || ''
  const gatewayUrl = envFirst(['WA_GATEWAY_BASE_URL', 'WHATSAPP_GATEWAY_URL']).replace(/\/$/, '')
  const projectToken = envFirst(['WA_PROJECT_TOKEN'])
  const projectId = envFirst(['WA_PROJECT_ID'])
  const inboundWebhookSecret = envFirst(['WA_INBOUND_WEBHOOK_SECRET'])
  const mode = (process.env.WHATSAPP_PROVIDER?.trim() || 'auto').toLowerCase()

  const cloudOk = isCloudOutboundReady(accessToken, phoneNumberId)
  const gatewayOk = isGatewayOutboundReady(gatewayUrl, projectToken)

  let provider: WhatsAppProvider = 'none'
  if (mode === 'gateway') {
    provider = gatewayOk ? 'gateway' : 'none'
  } else if (mode === 'cloud') {
    provider = cloudOk ? 'cloud' : 'none'
  } else {
    // auto
    if (gatewayOk) provider = 'gateway'
    else if (cloudOk) provider = 'cloud'
    else provider = 'none'
  }

  return {
    provider,
    verifyToken,
    accessToken,
    phoneNumberId,
    appSecret,
    apiVersion,
    allowedPhones: parsePhoneList(process.env.WHATSAPP_ALLOWED_PHONES),
    bridgeSecret,
    gatewayUrl,
    projectToken,
    projectId,
    inboundWebhookSecret,
  }
}

export function isWhatsAppOutboundReady(config: WhatsAppConfig | null | undefined): boolean {
  if (!config) return false
  return config.provider === 'gateway' || config.provider === 'cloud'
}

/** Meta webhook GET 驗證是否可用 */
export function isWhatsAppCloudVerifyReady(config: WhatsAppConfig): boolean {
  return Boolean(config.verifyToken)
}

export function graphMessagesUrl(config: WhatsAppConfig) {
  return `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`
}
