/**
 * WhatsApp Multi-Project Cloud Gateway client.
 * Contract: third-party integration guide (docs/reference/…).
 * Outbound is text-only. Do not call /v1/agent/*.
 */

const DEFAULT_BASE = 'https://wa-bot-2424242.up.railway.app'

function baseUrl() {
  return (process.env.WA_GATEWAY_BASE_URL || DEFAULT_BASE).replace(/\/$/, '')
}

function projectToken() {
  const token = process.env.WA_PROJECT_TOKEN?.trim()
  if (!token) throw new Error('WA_PROJECT_TOKEN is not set')
  return token
}

async function gatewayFetch(path: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${projectToken()}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  })
  const text = await res.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = { raw: text }
  }
  return { ok: res.ok, status: res.status, json }
}

export async function getGatewayHealth() {
  const res = await fetch(`${baseUrl()}/v1/health`)
  return res.json()
}

export type RoutingSnapshot = {
  allowedPhones: string[]
  groups: Array<{ jid: string; label: string; enabled: boolean }>
}

export async function getRouting() {
  return gatewayFetch('/v1/routing')
}

/** Full replace of routing snapshot — never PUT empty arrays by accident. */
export async function putRouting(snapshot: RoutingSnapshot) {
  return gatewayFetch('/v1/routing', {
    method: 'PUT',
    body: JSON.stringify(snapshot),
  })
}

export type SendMessageInput = {
  to: string
  text: string
  idempotencyKey: string
  priority?: 'conversation' | 'system' | 'broadcast'
}

export async function sendTextMessage(input: SendMessageInput) {
  const text = input.text.slice(0, 4000)
  return gatewayFetch('/v1/messages', {
    method: 'POST',
    body: JSON.stringify({
      to: input.to,
      text,
      idempotencyKey: input.idempotencyKey,
      priority: input.priority ?? 'system',
    }),
  })
}

export async function getMessageStatus(id: string) {
  return gatewayFetch(`/v1/messages/${encodeURIComponent(id)}`)
}
