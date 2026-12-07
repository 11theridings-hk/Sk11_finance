import { sendWhatsAppText } from './client'
import {
  inboundSenderDigits,
  replyIdempotencyKey,
  type WhatappbotInboundEvent,
} from './gatewayProtocol'
import { logWhatsAppMessage } from './messageLog'
import { processWhatsAppInboundText } from './processInbound'

/**
 * Handle one Whatappbot inbound event after HMAC verification.
 * Groups stay broadcast-only. Replies are enqueued with `POST /v1/messages`
 * (the webhook response is not the reply).
 */
export async function handleWhatappbotInbound(event: WhatappbotInboundEvent): Promise<void> {
  if (event.chatType === 'group') {
    await logWhatsAppMessage({
      direction: 'IN',
      kind: 'deny',
      peer: event.chatId,
      body: event.text || '',
      status: 'IGNORED',
      messageId: event.eventId,
      meta: { source: 'whatappbot', chatType: 'group' },
    })
    return
  }

  const from = inboundSenderDigits(event)
  const text = (event.text || '').trim()
  if (!from || !text) {
    await logWhatsAppMessage({
      direction: 'IN',
      kind: 'deny',
      peer: from || event.chatId,
      body: event.text || '',
      status: 'IGNORED',
      messageId: event.eventId,
      error: !from ? 'unresolved_sender' : 'no_text',
      meta: { source: 'whatappbot', chatType: 'dm' },
    })
    return
  }

  let reply: string | null
  try {
    reply = await processWhatsAppInboundText(from, text, { messageId: event.eventId })
  } catch (e: unknown) {
    console.error('[whatappbot] inbound handler error', e)
    reply = '系統處理時發生錯誤，請稍後再試或登入網頁操作。'
  }

  if (!reply) return

  const sent = await sendWhatsAppText(from, reply, {
    priority: 'conversation',
    idempotencyKey: replyIdempotencyKey(event.eventId),
  })
  if (!sent.ok) {
    console.error('[whatappbot] reply enqueue failed', sent.error, event.eventId)
  }
}
