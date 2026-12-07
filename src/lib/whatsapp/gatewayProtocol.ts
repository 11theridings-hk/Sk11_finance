import { createHmac, timingSafeEqual } from 'crypto'

/** Matches cloud-gateway `signWebhookBody` and demo-project HMAC (timestamp.body, hex). */
export const WEBHOOK_MAX_SKEW_SECONDS = 300

export type MessagePriority = 'conversation' | 'system' | 'broadcast'

export type WhatappbotInboundEvent = {
  eventId: string
  projectId: string
  chatType: 'dm' | 'group'
  chatId: string
  senderPhone: string | null
  text: string | null
  timestamp: string
}

export function signWebhookBody(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`, 'utf8').digest('hex')
}

export function verifyWebhookSignature(input: {
  secret: string
  timestamp: string
  body: string
  signature: string
  maxSkewSeconds?: number
  nowMs?: number
}): { ok: true } | { ok: false; reason: string } {
  const maxSkew = input.maxSkewSeconds ?? WEBHOOK_MAX_SKEW_SECONDS
  const ts = Number(input.timestamp)
  if (!Number.isFinite(ts)) {
    return { ok: false, reason: 'invalid_timestamp' }
  }
  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000)
  if (Math.abs(nowSec - ts) > maxSkew) {
    return { ok: false, reason: 'timestamp_skew' }
  }

  const expected = signWebhookBody(input.secret, input.timestamp, input.body)
  const left = Buffer.from(expected)
  const right = Buffer.from(input.signature || '')
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { ok: false, reason: 'bad_signature' }
  }
  return { ok: true }
}

export function parseInboundEvent(payload: unknown): WhatappbotInboundEvent | null {
  if (!payload || typeof payload !== 'object') return null
  const rec = payload as Record<string, unknown>
  const eventId = typeof rec.eventId === 'string' ? rec.eventId.trim() : ''
  const chatId = typeof rec.chatId === 'string' ? rec.chatId.trim() : ''
  const chatType = rec.chatType === 'dm' || rec.chatType === 'group' ? rec.chatType : null
  if (!eventId || !chatType || !chatId) return null

  const senderRaw = rec.senderPhone
  const senderPhone =
    typeof senderRaw === 'string' ? senderRaw : senderRaw == null ? null : null
  const text = typeof rec.text === 'string' ? rec.text : rec.text == null ? null : null
  return {
    eventId,
    projectId: typeof rec.projectId === 'string' ? rec.projectId : '',
    chatType,
    chatId,
    senderPhone,
    text,
    timestamp: typeof rec.timestamp === 'string' ? rec.timestamp : '',
  }
}

/**
 * Phone digits for SK11 identity.
 * Prefer `senderPhone`. Fall back to a @c.us / bare chat id.
 * @lid is not a phone number; @g.us is the group, not the sender.
 */
export function inboundSenderDigits(event: WhatappbotInboundEvent): string {
  const fromSender = String(event.senderPhone || '').replace(/\D/g, '')
  if (fromSender.length >= 8) return fromSender
  const chat = event.chatId || ''
  const lower = chat.toLowerCase()
  if (lower.endsWith('@lid') || lower.endsWith('@g.us')) return ''
  const digits = chat.replace(/\D/g, '')
  return digits.length >= 8 ? digits : ''
}

/** Outbound idempotency key for a gateway inbound event (`POST /v1/messages`). */
export function replyIdempotencyKey(eventId: string): string {
  const safe = eventId.replace(/[^\w.:@-]/g, '').slice(0, 180)
  return `reply-${safe || 'event'}`
}
