/** Pull a WhatsApp group JID out of a stored inbound webhook payload. */

export type InboundPayloadShape = {
  chatType?: string
  chatId?: string
  text?: string | null
  raw?: unknown
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function normalizeCandidate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const jid = value.trim().toLowerCase()
  if (!jid.endsWith('@g.us')) return null
  return jid
}

/**
 * Gateway only forwards group messages whose chatId is already in routing.
 * Still accept @g.us from chatId even if chatType is missing / differently cased,
 * and fall back to a few common nested raw fields from wwebjs-shaped payloads.
 */
export function extractInboundGroupJid(payload: unknown): string | null {
  const p = asRecord(payload)
  if (!p) return null

  const fromChatId = normalizeCandidate(p.chatId)
  if (fromChatId) return fromChatId

  const raw = asRecord(p.raw)
  if (!raw) return null

  for (const key of ['chatId', 'from', 'id']) {
    const direct = normalizeCandidate(raw[key])
    if (direct) return direct
  }

  const chat = asRecord(raw.chat)
  if (chat) {
    const nested = normalizeCandidate(chat.id) || normalizeCandidate(chat.chatId)
    if (nested) return nested
    const idObj = asRecord(chat.id)
    if (idObj) {
      const serialized = normalizeCandidate(idObj._serialized)
      if (serialized) return serialized
    }
  }

  return null
}

export function inboundChatType(payload: unknown): string {
  const p = asRecord(payload)
  const raw = typeof p?.chatType === 'string' ? p.chatType.trim().toLowerCase() : ''
  if (raw) return raw
  if (extractInboundGroupJid(payload)) return 'group'
  return 'unknown'
}
