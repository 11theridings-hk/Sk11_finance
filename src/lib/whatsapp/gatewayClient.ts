import { randomUUID } from 'crypto'
import { getWhatsAppConfig, type WhatsAppConfig } from './config'
import type { MessagePriority } from './gatewayProtocol'

export type RoutingGroup = {
  jid: string
  label?: string
  enabled?: boolean
}

export type ProjectRoutingSnapshot = {
  projectId: string
  version: number
  updatedAt: string
  allowedPhones: string[]
  groups: RoutingGroup[]
}

export type WhatappbotGatewayStatus = {
  configured: boolean
  inboundConfigured: boolean
  provider: WhatsAppConfig['provider']
  gatewayHost: string | null
  healthOk: boolean | null
  agentConnected: boolean | null
}

function gatewayConfig(): WhatsAppConfig {
  return getWhatsAppConfig()
}

export function isWhatappbotGatewayConfigured(config: WhatsAppConfig = gatewayConfig()): boolean {
  return Boolean(config.gatewayUrl && config.projectToken)
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
}

function errorFromBody(status: number, json: unknown): string {
  if (json && typeof json === 'object') {
    const rec = json as Record<string, unknown>
    const code = typeof rec.error === 'string' ? rec.error : ''
    const message = typeof rec.message === 'string' ? rec.message : ''
    const detail = [code, message].filter(Boolean).join(': ')
    if (detail) return detail.slice(0, 300)
  }
  return `Gateway HTTP ${status}`
}

function safeHost(gatewayUrl: string): string | null {
  if (!gatewayUrl) return null
  try {
    return new URL(gatewayUrl).host
  } catch {
    return null
  }
}

async function readJson(res: Response): Promise<unknown> {
  return res.json().catch(() => ({}))
}

/**
 * Enqueue a text send. The local-agent leases the job; SK11 does not call the iMac.
 * `POST {gateway}/v1/messages`
 */
export async function enqueueWhatappbotText(input: {
  to: string
  text: string
  idempotencyKey?: string
  priority?: MessagePriority
}): Promise<{ ok: true; messageId?: string } | { ok: false; error: string }> {
  const config = gatewayConfig()
  if (!isWhatappbotGatewayConfigured(config)) {
    return { ok: false, error: 'Whatappbot gateway is not configured' }
  }
  const text = input.text
  if (!text) return { ok: false, error: 'Empty message' }

  try {
    const res = await fetch(`${config.gatewayUrl}/v1/messages`, {
      method: 'POST',
      headers: authHeaders(config.projectToken),
      body: JSON.stringify({
        to: input.to,
        text,
        idempotencyKey: input.idempotencyKey || `push-${randomUUID()}`,
        priority: input.priority || 'system',
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
    const json = (await readJson(res)) as {
      ok?: boolean
      message?: { id?: string }
    }
    if (!res.ok || json.ok === false) {
      return { ok: false, error: errorFromBody(res.status, json) }
    }
    return { ok: true, messageId: json.message?.id }
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Failed to reach Whatappbot gateway' }
  }
}

export async function getProjectRouting(): Promise<
  { ok: true; routing: ProjectRoutingSnapshot } | { ok: false; error: string }
> {
  const config = gatewayConfig()
  if (!isWhatappbotGatewayConfigured(config)) {
    return { ok: false, error: 'Whatappbot gateway is not configured' }
  }
  try {
    const res = await fetch(`${config.gatewayUrl}/v1/routing`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${config.projectToken}`, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    const json = (await readJson(res)) as { ok?: boolean; routing?: ProjectRoutingSnapshot }
    if (!res.ok || json.ok === false || !json.routing) {
      return { ok: false, error: errorFromBody(res.status, json) }
    }
    return { ok: true, routing: json.routing }
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Failed to read Whatappbot routing' }
  }
}

export async function putProjectRouting(input: {
  allowedPhones: string[]
  groups: RoutingGroup[]
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const config = gatewayConfig()
  if (!isWhatappbotGatewayConfigured(config)) {
    return { ok: false, error: 'Whatappbot gateway is not configured' }
  }
  try {
    const res = await fetch(`${config.gatewayUrl}/v1/routing`, {
      method: 'PUT',
      headers: authHeaders(config.projectToken),
      body: JSON.stringify({
        allowedPhones: input.allowedPhones,
        groups: input.groups.map((g) => ({
          jid: g.jid,
          label: g.label,
          enabled: g.enabled !== false,
        })),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
    const json = await readJson(res)
    if (!res.ok) {
      return { ok: false, error: errorFromBody(res.status, json) }
    }
    return { ok: true }
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Failed to update Whatappbot routing' }
  }
}

/** Public `GET /v1/health`. Does not send the project token. */
export async function fetchWhatappbotGatewayStatus(): Promise<WhatappbotGatewayStatus> {
  const config = gatewayConfig()
  const base: WhatappbotGatewayStatus = {
    configured: isWhatappbotGatewayConfigured(config),
    inboundConfigured: Boolean(config.inboundWebhookSecret),
    provider: config.provider,
    gatewayHost: safeHost(config.gatewayUrl),
    healthOk: null,
    agentConnected: null,
  }
  if (!config.gatewayUrl) return base
  try {
    const res = await fetch(`${config.gatewayUrl}/v1/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    })
    const json = (await readJson(res)) as {
      ok?: boolean
      agent?: { connected?: boolean }
    }
    return {
      ...base,
      healthOk: res.ok && json.ok !== false,
      agentConnected: res.ok ? Boolean(json.agent?.connected) : null,
    }
  } catch {
    return { ...base, healthOk: false, agentConnected: null }
  }
}
