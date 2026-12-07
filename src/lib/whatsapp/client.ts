import {
  getWhatsAppConfig,
  graphMessagesUrl,
  isWhatsAppOutboundReady,
  type WhatsAppConfig,
} from './config'
import { enqueueWhatappbotText } from './gatewayClient'
import type { MessagePriority } from './gatewayProtocol'
import { logWhatsAppMessage } from './messageLog'

export type SendWhatsAppOptions = {
  /** Whatappbot queue priority. Replies use conversation; reminders use broadcast. */
  priority?: MessagePriority
  /** Stable key so a retry does not enqueue a second job. */
  idempotencyKey?: string
}

export type SendTextResult = {
  ok: boolean
  messageId?: string
  error?: string
}

async function sendViaCloud(config: WhatsAppConfig, toDigits: string, text: string): Promise<SendTextResult> {
  try {
    const res = await fetch(graphMessagesUrl(config), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toDigits,
        type: 'text',
        text: { preview_url: false, body: text },
      }),
    })

    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[]
      error?: { message?: string }
    }

    if (!res.ok) {
      return {
        ok: false,
        error: json?.error?.message || `Graph API HTTP ${res.status}`,
      }
    }

    return { ok: true, messageId: json.messages?.[0]?.id }
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Failed to send WhatsApp message' }
  }
}

async function sendViaGateway(
  to: string,
  text: string,
  options?: SendWhatsAppOptions,
): Promise<SendTextResult> {
  const queued = await enqueueWhatappbotText({
    to,
    text,
    priority: options?.priority || 'system',
    idempotencyKey: options?.idempotencyKey,
  })
  if (!queued.ok) return { ok: false, error: queued.error }
  return { ok: true, messageId: queued.messageId }
}

function resolveOutboundRecipient(to: string): { kind: 'phone' | 'group'; value: string } | null {
  const raw = String(to || '').trim()
  if (!raw) return null
  const lower = raw.toLowerCase()
  if (lower.endsWith('@g.us')) {
    const user = raw.slice(0, raw.indexOf('@')).replace(/\D/g, '')
    return user ? { kind: 'group', value: `${user}@g.us` } : null
  }
  if (lower.endsWith('@c.us') || lower.endsWith('@s.whatsapp.net')) {
    const user = raw.slice(0, raw.indexOf('@')).replace(/\D/g, '')
    return user ? { kind: 'phone', value: user } : null
  }
  const digits = raw.replace(/\D/g, '')
  return digits ? { kind: 'phone', value: digits } : null
}

/**
 * 發送純文字。gateway 會把訊息排進 Whatappbot（POST /v1/messages），由本機 agent 租用後送出。
 * cloud 仍走 Meta Graph API。
 * to：收件人電話（E.164 純數字）或群組 JID（…@g.us）。群組僅 gateway 支援。
 */
export async function sendWhatsAppText(
  to: string,
  body: string,
  options?: SendWhatsAppOptions,
): Promise<SendTextResult> {
  const config = getWhatsAppConfig()
  if (!isWhatsAppOutboundReady(config)) {
    const result = { ok: false as const, error: 'WhatsApp outbound not configured' }
    await logWhatsAppMessage({
      direction: 'OUT',
      kind: 'push',
      peer: String(to || ''),
      body,
      status: 'FAILED',
      error: result.error,
    })
    return result
  }

  const recipient = resolveOutboundRecipient(to)
  if (!recipient) {
    const result = { ok: false as const, error: 'Invalid recipient' }
    await logWhatsAppMessage({
      direction: 'OUT',
      kind: 'push',
      peer: String(to || ''),
      body,
      status: 'FAILED',
      error: result.error,
    })
    return result
  }

  const text = body.length > 4000 ? `${body.slice(0, 3990)}…` : body
  const peer = recipient.value

  let result: SendTextResult
  if (recipient.kind === 'group') {
    if (config.provider !== 'gateway') {
      result = { ok: false, error: 'Group send requires WHATSAPP_PROVIDER=gateway' }
    } else {
      result = await sendViaGateway(recipient.value, text, options)
    }
  } else if (config.provider === 'gateway') {
    result = await sendViaGateway(recipient.value, text, options)
  } else {
    result = await sendViaCloud(config, recipient.value, text)
  }

  await logWhatsAppMessage({
    direction: 'OUT',
    kind: 'push',
    peer,
    body: text,
    status: result.ok ? 'OK' : 'FAILED',
    error: result.error || null,
    messageId: result.messageId || null,
    meta: {
      provider: config.provider,
      recipientKind: recipient.kind,
      priority: options?.priority || null,
    },
  })
  return result
}
