import { randomUUID } from 'crypto'
import { can } from '@/lib/roles'
import { sendTextMessage } from '@/lib/whatsapp/gateway'
import { resolveWhatsAppActor } from '@/lib/whatsapp/actor'
import {
  clearPendingAction,
  getPendingAction,
  isCancelText,
  isConfirmText,
  setPendingAction,
} from '@/lib/whatsapp/pending'
import { analyzeWhatsAppText } from '@/lib/whatsapp/ai/analyze'
import { polishWhatsAppReply } from '@/lib/whatsapp/ai/polish'
import {
  appendDialogTurns,
  formatDialogForPrompt,
  getDialogTurns,
} from '@/lib/whatsapp/dialog-context'
import { isModuleActive } from '@/lib/modules'
import { getSkill } from '@/lib/whatsapp/skills/registry'
import { buildHelpReply } from '@/lib/whatsapp/help-guide'
import { recordOpsInteraction } from '@/lib/ops-log/write'
import type { SessionUser } from '@/lib/auth'
import type { OpsOutcome } from '@prisma/client'

export type InboundPayload = {
  eventId?: string
  projectId?: string
  chatType?: string
  chatId?: string
  senderPhone?: string
  text?: string
  timestamp?: number | string
}

async function reply(to: string, text: string, eventId: string) {
  if (!process.env.WA_PROJECT_TOKEN?.trim()) {
    return { ok: false as const, skipped: true as const, error: 'WA_PROJECT_TOKEN missing' }
  }
  const polished = await polishWhatsAppReply(text)
  try {
    const res = await sendTextMessage({
      to,
      text: polished,
      idempotencyKey: `inbound-reply:${eventId}:${randomUUID().slice(0, 8)}`,
      priority: 'conversation',
    })
    return { ok: res.ok, status: res.status, json: res.json }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'send_failed' }
  }
}

function logWa(opts: {
  actorUserId?: string | null
  kind: string
  outcome: OpsOutcome
  intent?: string | null
  narrative: string
  metrics?: Record<string, unknown>
}) {
  recordOpsInteraction({
    channel: 'WHATSAPP',
    actorUserId: opts.actorUserId,
    kind: opts.kind,
    outcome: opts.outcome,
    intent: opts.intent,
    path: '/api/whatsapp/inbound',
    narrative: opts.narrative,
    metrics: opts.metrics,
  })
}

async function handleConfirm(actor: SessionUser, address: string, eventId: string) {
  const pending = await getPendingAction(address)
  if (!pending || pending.userId !== actor.userId) {
    await reply(address, '目前沒有待確認的操作。可直接說明你想做什麼。', eventId)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_CONFIRM_EMPTY',
      outcome: 'NEED_INFO',
      narrative: `${actor.name} 回確認但無待確認操作`,
    })
    return
  }
  const skill = getSkill(pending.intent as Parameters<typeof getSkill>[0])
  if (!skill) {
    await clearPendingAction(address)
    await reply(address, '待確認操作已失效，請重新發送。', eventId)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_CONFIRM_STALE',
      outcome: 'FAILED',
      intent: pending.intent,
      narrative: `${actor.name} 確認失敗：待確認 intent 已失效`,
    })
    return
  }
  if (skill.capability && !can(actor, skill.capability)) {
    await clearPendingAction(address)
    await reply(address, `你的帳號無權完成「${skill.label}」。`, eventId)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_CONFIRM_FORBIDDEN',
      outcome: 'FORBIDDEN',
      intent: pending.intent,
      narrative: `${actor.name} 無權確認「${skill.label}」`,
    })
    return
  }
  if (skill.moduleId && !(await isModuleActive(skill.moduleId))) {
    await clearPendingAction(address)
    await reply(address, `「${skill.label}」所屬板塊尚未開通或已到期。`, eventId)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_MODULE_DISABLED',
      outcome: 'FORBIDDEN',
      intent: pending.intent,
      narrative: `${actor.name} 確認失敗：模組 ${skill.moduleId} 未開通`,
    })
    return
  }
  const result = await skill.execute(actor, pending.payload as Record<string, unknown>)
  await clearPendingAction(address)
  await reply(address, result.replyText, eventId)
  logWa({
    actorUserId: actor.userId,
    kind: 'WA_CONFIRM',
    outcome: result.ok ? 'OK' : 'FAILED',
    intent: pending.intent,
    narrative: result.ok
      ? `${actor.name} 確認完成「${skill.label}」`
      : `${actor.name} 確認「${skill.label}」失敗`,
  })
}

async function handleCancel(actor: SessionUser, address: string, eventId: string) {
  const pending = await getPendingAction(address)
  if (!pending) {
    await reply(address, '沒有進行中的操作需要取消。', eventId)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_CANCEL_EMPTY',
      outcome: 'NEED_INFO',
      narrative: `${actor.name} 回取消但無進行中操作`,
    })
    return
  }
  const intent = pending.intent
  await clearPendingAction(address)
  await reply(address, '已取消。', eventId)
  logWa({
    actorUserId: actor.userId,
    kind: 'WA_CANCEL',
    outcome: 'CANCELLED',
    intent,
    narrative: `${actor.name} 取消待確認操作（${intent}）`,
  })
}

/**
 * After HMAC + dedupe store: resolve actor (whitelist + role),
 * run heuristic (optional LLM) intent, enforce capability.
 * Three pillars: remind / pull / upload — pulls reply immediately;
 * upload_menu / open_ledger_entry reply with menu or web links;
 * other remind + upload writes still use confirm-before-write.
 */
export async function processInboundEvent(payload: InboundPayload) {
  const eventId = String(payload.eventId || '')
  const text = String(payload.text || '').trim()
  const resolved = await resolveWhatsAppActor(payload.senderPhone)

  if (!resolved.ok) {
    // Do not tip off non-whitelist numbers with capability details.
    if (resolved.address && process.env.WA_PROJECT_TOKEN) {
      await reply(
        resolved.address,
        '此號碼未在系統白名單，或尚未綁定用戶。請聯絡管理員於「用戶」頁加入 WhatsApp 白名單。',
        eventId || randomUUID()
      )
    }
    recordOpsInteraction({
      channel: 'WHATSAPP',
      kind: 'WA_NOT_WHITELISTED',
      outcome: 'FORBIDDEN',
      narrative: `未白名單或未綁定用戶嘗試入站（${resolved.reason}）`,
      metrics: { reason: resolved.reason },
    })
    return { handled: false, reason: resolved.reason }
  }

  const { actor, address } = resolved

  const remember = async (userText: string, assistantText: string, intent?: string) => {
    await appendDialogTurns({
      address,
      userId: actor.userId,
      turns: [
        { role: 'user', text: userText },
        { role: 'assistant', text: assistantText, intent },
      ],
    })
  }

  if (!text) {
    const help = await buildHelpReply(actor, undefined, { phoneDigits: address })
    await reply(address, help, eventId)
    await remember('(空白)', help, 'help')
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_EMPTY_HELP',
      outcome: 'OK',
      intent: 'help',
      narrative: `${actor.name} 空白訊息，回幫助`,
    })
    return { handled: true, reason: 'empty_text_help' }
  }

  if (isConfirmText(text)) {
    await handleConfirm(actor, address, eventId)
    await remember(text, '（確認）', 'confirm')
    return { handled: true, reason: 'confirm' }
  }
  if (isCancelText(text)) {
    await handleCancel(actor, address, eventId)
    await remember(text, '已取消', 'cancel')
    return { handled: true, reason: 'cancel' }
  }

  const recentTurns = await getDialogTurns(address)
  const recentContext = formatDialogForPrompt(recentTurns)

  // New intent replaces any previous pending draft.
  const analysis = await analyzeWhatsAppText(text, { recentContext })
  const usedAi = Boolean(analysis.notes?.startsWith('llm'))

  if (analysis.intent === 'help' || analysis.intent === 'unknown') {
    const focusRaw = analysis.fields?.focusIntent
    const focus =
      analysis.intent === 'unknown'
        ? undefined
        : typeof focusRaw === 'string'
          ? (focusRaw as Parameters<typeof buildHelpReply>[1])
          : undefined
    const guide = await buildHelpReply(actor, focus, { phoneDigits: address })
    const replyText =
      analysis.intent === 'unknown'
        ? [
            '未能對應系統指令（本助手只處理營運指令，不提供閒聊／私人記事）。',
            '',
            guide,
          ].join('\n')
        : guide
    await reply(address, replyText, eventId)
    await remember(text, replyText, analysis.intent)
    logWa({
      actorUserId: actor.userId,
      kind: analysis.intent === 'unknown' ? 'WA_UNKNOWN' : 'WA_HELP',
      outcome: analysis.intent === 'unknown' ? 'UNKNOWN' : 'OK',
      intent: analysis.intent,
      narrative:
        analysis.intent === 'unknown'
          ? `${actor.name} 訊息未能對應系統指令（notes=${analysis.notes || '—'}）`
          : `${actor.name} 查看幫助${focus ? `（focus=${focus}）` : ''}`,
      metrics: {
        notes: analysis.notes,
        usedAi,
        hadContext: Boolean(recentContext),
      },
    })
    return { handled: true, reason: analysis.intent }
  }

  const skill = getSkill(analysis.intent)
  if (!skill) {
    const help = await buildHelpReply(actor, undefined, { phoneDigits: address })
    await reply(address, help, eventId)
    await remember(text, help, analysis.intent)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_NO_SKILL',
      outcome: 'FAILED',
      intent: analysis.intent,
      narrative: `${actor.name} intent=${analysis.intent} 無對應 skill`,
    })
    return { handled: true, reason: 'no_skill' }
  }

  if (skill.capability && !can(actor, skill.capability)) {
    const replyText = [
      `你的帳號無權使用「${skill.label}」。`,
      `角色：${actor.role}`,
      '',
      '回「幫助」查看你可用的指令說明。',
    ].join('\n')
    await reply(address, replyText, eventId)
    await remember(text, replyText, analysis.intent)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_FORBIDDEN',
      outcome: 'FORBIDDEN',
      intent: analysis.intent,
      narrative: `${actor.name} 無權使用「${skill.label}」`,
    })
    return { handled: true, reason: 'forbidden' }
  }

  if (skill.moduleId && !(await isModuleActive(skill.moduleId))) {
    const replyText = [
      `「${skill.label}」所屬板塊尚未開通或已到期。`,
      '',
      '回「幫助」查看目前可用的指令。',
    ].join('\n')
    await reply(address, replyText, eventId)
    await remember(text, replyText, analysis.intent)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_MODULE_DISABLED',
      outcome: 'FORBIDDEN',
      intent: analysis.intent,
      narrative: `${actor.name} 模組 ${skill.moduleId} 未開通（${skill.label}）`,
    })
    return { handled: true, reason: 'module_disabled' }
  }

  const prepared = await skill.prepare(actor, analysis)
  if (!prepared.ok) {
    await reply(address, prepared.replyText, eventId)
    await remember(text, prepared.replyText, analysis.intent)
    const outcome: OpsOutcome =
      prepared.kind === 'forbidden'
        ? 'FORBIDDEN'
        : prepared.kind === 'need_info'
          ? 'NEED_INFO'
          : 'FAILED'
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_PREPARE',
      outcome,
      intent: analysis.intent,
      narrative: `${actor.name}「${skill.label}」prepare=${prepared.kind}`,
      metrics: { notes: analysis.notes, usedAi, hadContext: Boolean(recentContext) },
    })
    return { handled: true, reason: prepared.kind }
  }

  if (prepared.immediate === true) {
    await reply(address, prepared.replyText, eventId)
    await remember(text, prepared.replyText, analysis.intent)
    logWa({
      actorUserId: actor.userId,
      kind: 'WA_COMMAND',
      outcome: 'OK',
      intent: analysis.intent,
      narrative: `${actor.name} 即時完成「${skill.label}」`,
      metrics: { notes: analysis.notes, immediate: true, usedAi },
    })
    return { handled: true, reason: 'immediate' }
  }

  await setPendingAction({
    address,
    userId: actor.userId,
    intent: prepared.intent,
    payload: prepared.payload,
    previewText: prepared.previewText,
  })
  await reply(address, prepared.previewText, eventId)
  await remember(text, prepared.previewText, prepared.intent)
  logWa({
    actorUserId: actor.userId,
    kind: 'WA_AWAIT_CONFIRM',
    outcome: 'OK',
    intent: prepared.intent,
    narrative: `${actor.name}「${skill.label}」待確認`,
    metrics: { notes: analysis.notes },
  })
  return { handled: true, reason: 'awaiting_confirm' }
}
