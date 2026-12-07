import { resolveWhatsAppActor } from './identity'
import { handleWhatsAppCommand } from './commands'
import { polishWhatsAppOutboundText } from './llmOutbound'
import { detectWhatsAppLocale } from './locale'
import { logWhatsAppMessage } from './messageLog'

/**
 * 處理一則入站文字，回傳應回覆用戶的訊息（不含發送）。
 * Meta webhook 與 Whatappbot 入站共用。
 *
 * 回傳 null = 不應回覆（非白名單等）；呼叫端須略過發送。
 */
export async function processWhatsAppInboundText(
  from: string,
  text: string,
  options?: { messageId?: string },
): Promise<string | null> {
  const peer = String(from || '').replace(/\D/g, '') || String(from || '')
  const { actor, reason, silent } = await resolveWhatsAppActor(from)
  if (!actor) {
    await logWhatsAppMessage({
      direction: 'IN',
      kind: silent ? 'deny' : 'deny',
      peer,
      body: text,
      status: 'DENIED',
      error: reason || 'unauthorized',
      messageId: options?.messageId,
    })
    if (silent) return null
    const locale = detectWhatsAppLocale(text)
    const denyReply =
      locale === 'en'
        ? `⛔ ${reason || 'Unauthorized'}`
        : `⛔ ${reason || '未授權'}`
    await logWhatsAppMessage({
      direction: 'OUT',
      kind: 'command_reply',
      peer,
      body: denyReply,
      status: 'OK',
    })
    return denyReply
  }

  await logWhatsAppMessage({
    direction: 'IN',
    kind: 'command',
    peer,
    body: text,
    status: 'OK',
    messageId: options?.messageId,
    meta: { userId: actor.userId },
  })

  const locale = detectWhatsAppLocale(text)
  let reply = await handleWhatsAppCommand(actor, text)
  // 確認卡／說明／報表（含匯出 URL、私帳數字）不潤飾
  const skipPolish =
    /^(請確認公帳|請確認【私帳】|請確認建立事項|請確認合約草稿|Please confirm this (PUBLIC|【PRIVATE】|matter|CONTRACT)|✅ 已入帳|✅ Posted|✅ 已建立|✅ Matter|✅ Contract|你好，|Hi,|未能辨識|Could not understand|已取消|Pending action cancelled|沒有待確認|No pending|📌|📒|🔒|📄|📊|⏰|📂|🏦|✅ 確認)/.test(
      reply,
    ) ||
    reply.includes('回覆「確認」') ||
    reply.includes('Reply confirm') ||
    reply.includes('指令用法') ||
    reply.includes('— usage') ||
    reply.includes('/api/exports/whatsapp/') ||
    /【私帳】|PRIVATE ledger|PRIVATE】/.test(reply)

  if (!skipPolish) {
    reply = await polishWhatsAppOutboundText(reply, locale)
  }

  await logWhatsAppMessage({
    direction: 'OUT',
    kind: 'command_reply',
    peer,
    body: reply,
    status: 'OK',
    meta: { locale },
  })
  return reply
}
