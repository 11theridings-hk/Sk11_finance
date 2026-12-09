'use server'

import { randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/auth'
import { requireCapability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import {
  getGatewayHealth,
  getMessageStatus,
  getRouting,
  sendTextMessage,
} from '@/lib/whatsapp/gateway'
import { normalizePhoneDigits } from '@/lib/whatsapp/actor'
import { normalizeGroupJid } from '@/lib/whatsapp/group-jid'
import { upsertGroupTarget } from '@/lib/whatsapp/ops-routing'
import { trySyncRoutingToGateway } from '@/lib/whatsapp/targets'
import { requireModule } from '@/lib/modules'

function resolveTestDestination(kind: string, rawTo: string) {
  const trimmed = String(rawTo || '').trim()
  if (!trimmed) throw new Error('請填目的地（群組 JID 或電話）')

  if (kind === 'group' || trimmed.toLowerCase().includes('@g.us')) {
    const jid = normalizeGroupJid(trimmed)
    if (!jid) throw new Error('群組 JID 無效')
    return { kind: 'group' as const, to: jid }
  }

  const phone = normalizePhoneDigits(trimmed)
  if (phone.length < 8) throw new Error('電話須為純數字（建議含區號，例如 8529…）')
  return { kind: 'dm' as const, to: phone }
}

export async function syncWhatsAppRoutingAction() {
  const session = await requireSession()
  await requireModule('whatsapp')
  requireCapability(session, 'manageWhatsApp')
  const result = await trySyncRoutingToGateway()
  revalidatePath('/settings/whatsapp')
  if (!result.ok) throw new Error(result.error || 'Gateway 同步失敗')
}

/** Save company-wide default WhatsApp group (大眾群) from Settings → WhatsApp. */
export async function saveWhatsAppDefaultGroupAction(formData: FormData) {
  const session = await requireSession()
  await requireModule('whatsapp')
  requireCapability(session, 'manageWhatsApp')

  await prisma.companyProfile.upsert({
    where: { id: 'default' },
    update: {},
    create: { id: 'default', companyName: '' },
  })
  const existing = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  const previous = existing?.whatsappDefaultGroupJid || null
  const raw = String(formData.get('whatsappDefaultGroupJid') || '').trim()
  const jid = raw ? normalizeGroupJid(raw) : null

  await prisma.companyProfile.update({
    where: { id: 'default' },
    data: { whatsappDefaultGroupJid: jid },
  })
  await upsertGroupTarget({
    jid,
    previousJid: previous,
    label: '大眾群組',
  })
  await trySyncRoutingToGateway()

  await writeAudit({
    entityType: 'CompanyProfile',
    entityId: 'default',
    action: 'UPDATE',
    summary: jid ? `設定 WhatsApp 大眾群 ${jid}` : '清除 WhatsApp 大眾群',
    actorId: session.userId,
  })

  revalidatePath('/settings/whatsapp')
  revalidatePath('/settings/company')
}

export async function probeWhatsAppGatewayAction() {
  const session = await requireSession()
  await requireModule('whatsapp')
  requireCapability(session, 'manageWhatsApp')

  const baseUrl = process.env.WA_GATEWAY_BASE_URL || 'https://wa-bot-2424242.up.railway.app'
  const hasToken = Boolean(process.env.WA_PROJECT_TOKEN)
  const hasSecret = Boolean(process.env.WA_INBOUND_WEBHOOK_SECRET)

  let health: unknown = null
  let healthError: string | null = null
  try {
    health = await getGatewayHealth()
  } catch (err) {
    healthError = err instanceof Error ? err.message : 'health_failed'
  }

  let routing: unknown = null
  let routingError: string | null = null
  if (hasToken) {
    try {
      const res = await getRouting()
      routing = { ok: res.ok, status: res.status, json: res.json }
      if (!res.ok) routingError = `HTTP ${res.status}`
    } catch (err) {
      routingError = err instanceof Error ? err.message : 'routing_failed'
    }
  } else {
    routingError = 'WA_PROJECT_TOKEN 未設定'
  }

  return {
    baseUrl,
    projectId: process.env.WA_PROJECT_ID || null,
    hasToken,
    hasSecret,
    health,
    healthError,
    routing,
    routingError,
  }
}

/** Ops test: enqueue one outbound text to a group JID or phone via Gateway. */
export async function sendWhatsAppTestMessageAction(formData: FormData) {
  const session = await requireSession()
  await requireModule('whatsapp')
  requireCapability(session, 'manageWhatsApp')

  if (!process.env.WA_PROJECT_TOKEN?.trim()) {
    throw new Error('WA_PROJECT_TOKEN 未設定，無法出站')
  }

  const kind = String(formData.get('kind') || 'group').trim().toLowerCase()
  const rawTo = String(formData.get('to') || '').trim()
  const customText = String(formData.get('text') || '').trim()
  const dest = resolveTestDestination(kind, rawTo)

  const stamp = new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })
  const text =
    customText ||
    `[deco sys 測試] ${dest.kind === 'group' ? '群組' : '私訊'}出站 ${stamp}`

  const idempotencyKey = `ops-test:${session.userId}:${randomUUID()}`
  const sent = await sendTextMessage({
    to: dest.to,
    text,
    idempotencyKey,
    priority: 'system',
  })

  if (!sent.ok) {
    const errCode =
      sent.json && typeof sent.json === 'object' && 'error' in sent.json
        ? String((sent.json as { error?: string }).error || '')
        : ''
    throw new Error(
      `出站失敗（HTTP ${sent.status}${errCode ? ` · ${errCode}` : ''}）`
    )
  }

  const messageId =
    sent.json &&
    typeof sent.json === 'object' &&
    'message' in sent.json &&
    (sent.json as { message?: { id?: string } }).message?.id
      ? String((sent.json as { message: { id?: string } }).message.id)
      : sent.json && typeof sent.json === 'object' && 'id' in sent.json
        ? String((sent.json as { id?: string }).id || '')
        : ''

  let status: unknown = null
  if (messageId) {
    try {
      const statusRes = await getMessageStatus(messageId)
      status = { ok: statusRes.ok, status: statusRes.status, json: statusRes.json }
    } catch (err) {
      status = { error: err instanceof Error ? err.message : 'status_failed' }
    }
  }

  await writeAudit({
    entityType: 'WhatsApp',
    entityId: dest.to,
    action: 'CREATE',
    summary: `測試出站 ${dest.kind} → ${dest.to}`,
    actorId: session.userId,
  })

  return {
    ok: true as const,
    kind: dest.kind,
    to: dest.to,
    text,
    idempotencyKey,
    messageId: messageId || null,
    enqueue: sent.json,
    deliveryStatus: status,
  }
}
