'use server'

import prisma from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { getSession } from './auth'
import { getCurrentLocale } from '@/lib/locale'
import { createTranslator } from '@/lib/i18n'
import {
  getWhatsAppAllowedPhones,
  saveWhatsAppAllowedPhones,
  type AllowedPhonesSource,
} from '@/lib/whatsapp/allowlist'
import { fetchGatewayWhatsAppGroups } from '@/lib/whatsapp/gatewayGroups'
import { fetchWhatappbotGatewayStatus, type WhatappbotGatewayStatus } from '@/lib/whatsapp/gatewayClient'
import { syncWhatappbotRouting } from '@/lib/whatsapp/routingSync'
import {
  getWhatsAppReminderGroups,
  normalizeGroupJid,
  saveWhatsAppReminderGroups,
  type WhatsAppGroupTarget,
} from '@/lib/whatsapp/groups'
import { normalizePhoneE164 } from '@/lib/whatsapp/phone'
import { mirrorPhoneToUserProfile } from '@/lib/whatsapp/phoneSync'

export type WhatsAppAllowlistSnapshot = {
  phones: string[]
  source: AllowedPhonesSource
  /** 是否有強制白名單（source 非 none） */
  enforced: boolean
}

export type { WhatsAppGroupTarget }
export type { WhatappbotGatewayStatus }

async function routingWarningAfterSave(): Promise<string | undefined> {
  const result = await syncWhatappbotRouting()
  if (!result.ok) return (result.error || 'routing_sync_failed').slice(0, 300)
  if (result.warning) return result.warning.slice(0, 400)
  return undefined
}

/**
 * 管理員：讀取已儲存的提醒／廣播目標群組。
 */
export async function listWhatsAppReminderGroups(): Promise<WhatsAppGroupTarget[]> {
  const session = await getSession()
  if (!session?.isAdmin) return []
  try {
    return await getWhatsAppReminderGroups()
  } catch {
    return []
  }
}

/**
 * 管理員：讀 Whatappbot 專案路由已登記的群組（GET /v1/routing）。
 * 閘道不會列出手機上的全部群組。
 */
export async function loadWhatsAppGroupsFromGateway() {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return {
      success: false as const,
      error: t('unauthorized'),
      groups: [] as { id: string; name: string }[],
      gatewayConfigured: false,
    }
  }

  const result = await fetchGatewayWhatsAppGroups()
  if (!result.ok) {
    return {
      success: false as const,
      error: result.error || t('whatsappGroupsFetchFail'),
      groups: result.groups,
      gatewayConfigured: result.gatewayConfigured,
    }
  }
  return {
    success: true as const,
    groups: result.groups,
    gatewayConfigured: result.gatewayConfigured,
  }
}

/**
 * 管理員：覆寫提醒目標群組清單。
 */
export async function updateWhatsAppReminderGroups(groups: WhatsAppGroupTarget[]) {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }

  try {
    const saved = await saveWhatsAppReminderGroups(groups)
    const routingWarning = await routingWarningAfterSave()
    revalidatePath('/admin')
    return { success: true as const, groups: saved, routingWarning }
  } catch (error: unknown) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : t('whatsappGroupsSaveFail'),
    }
  }
}

/**
 * 管理員：加入一個提醒目標群組（jid + 可選名稱）。
 */
export async function addWhatsAppReminderGroup(jid: string, name?: string) {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }

  const normalized = normalizeGroupJid(jid)
  if (!normalized) {
    return { success: false as const, error: t('whatsappGroupsInvalidJid') }
  }

  try {
    const current = await getWhatsAppReminderGroups()
    if (current.some((g) => g.jid === normalized)) {
      const routingWarning = await routingWarningAfterSave()
      return { success: true as const, groups: current, routingWarning }
    }
    const label = (name || '').trim() || normalized
    const saved = await saveWhatsAppReminderGroups([
      ...current,
      { jid: normalized, name: label },
    ])
    const routingWarning = await routingWarningAfterSave()
    revalidatePath('/admin')
    return { success: true as const, groups: saved, routingWarning }
  } catch (error: unknown) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : t('whatsappGroupsSaveFail'),
    }
  }
}

/**
 * 管理員：移除提醒目標群組。
 */
export async function removeWhatsAppReminderGroup(jid: string) {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }

  const normalized = normalizeGroupJid(jid)
  if (!normalized) {
    return { success: false as const, error: t('whatsappGroupsInvalidJid') }
  }

  try {
    const current = await getWhatsAppReminderGroups()
    const saved = await saveWhatsAppReminderGroups(
      current.filter((g) => g.jid !== normalized),
    )
    const routingWarning = await routingWarningAfterSave()
    revalidatePath('/admin')
    return { success: true as const, groups: saved, routingWarning }
  } catch (error: unknown) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : t('whatsappGroupsSaveFail'),
    }
  }
}

/**
 * 管理員：讀取目前有效的 WhatsApp 允許電話清單。
 */
export async function getWhatsAppAllowlist(): Promise<WhatsAppAllowlistSnapshot> {
  const session = await getSession()
  if (!session?.isAdmin) {
    return { phones: [], source: 'none', enforced: false }
  }
  try {
    const state = await getWhatsAppAllowedPhones()
    return {
      phones: state.phones,
      source: state.source,
      enforced: state.enforced !== null,
    }
  } catch {
    return { phones: [], source: 'none', enforced: false }
  }
}

/**
 * 管理員：覆寫整份白名單（寫入 SystemSetting）。
 */
export async function updateWhatsAppAllowlist(phones: string[]) {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }

  try {
    const saved = await saveWhatsAppAllowedPhones(phones)
    const routingWarning = await routingWarningAfterSave()
    revalidatePath('/admin')
    return { success: true as const, phones: saved, routingWarning }
  } catch (error: unknown) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : t('whatsappAllowlistFail'),
    }
  }
}

/**
 * 管理員：新增一組白名單電話。
 */
export async function addWhatsAppAllowlistPhone(phone: string) {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }

  const phoneE164 = normalizePhoneE164(phone)
  if (!phoneE164 || phoneE164.length < 8) {
    return { success: false as const, error: t('whatsappAllowlistInvalid') }
  }

  try {
    const current = await getWhatsAppAllowedPhones()
    if (current.phones.includes(phoneE164)) {
      const routingWarning = await routingWarningAfterSave()
      return { success: true as const, phones: current.phones, routingWarning }
    }
    const saved = await saveWhatsAppAllowedPhones([...current.phones, phoneE164])
    const routingWarning = await routingWarningAfterSave()
    revalidatePath('/admin')
    return { success: true as const, phones: saved, routingWarning }
  } catch (error: unknown) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : t('whatsappAllowlistFail'),
    }
  }
}

/**
 * 管理員：從白名單移除一組電話。
 */
export async function removeWhatsAppAllowlistPhone(phone: string) {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }

  const phoneE164 = normalizePhoneE164(phone)
  if (!phoneE164) {
    return { success: false as const, error: t('whatsappAllowlistInvalid') }
  }

  try {
    const current = await getWhatsAppAllowedPhones()
    const next = current.phones.filter((p) => p !== phoneE164)
    const saved = await saveWhatsAppAllowedPhones(next)
    const routingWarning = await routingWarningAfterSave()
    revalidatePath('/admin')
    return { success: true as const, phones: saved, routingWarning }
  } catch (error: unknown) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : t('whatsappAllowlistFail'),
    }
  }
}

/**
 * 管理員：綁定／更新 WhatsApp 電話與用戶。
 */
export async function upsertWhatsAppBinding(userId: string, phone: string, enabled = true) {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }

  const phoneE164 = normalizePhoneE164(phone)
  if (!phoneE164 || phoneE164.length < 8) {
    return { success: false as const, error: '電話格式無效（請含國碼，如 85291234567）' }
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
  if (!user) return { success: false as const, error: '用戶不存在' }

  // 若電話已被其他人綁定，先解除
  const existing = await prisma.whatsAppBinding.findUnique({ where: { phoneE164 } })
  if (existing && existing.userId !== userId) {
    await prisma.whatsAppBinding.delete({ where: { id: existing.id } })
  }

  // 一人一號：清掉該用戶其他綁定
  await prisma.whatsAppBinding.deleteMany({
    where: { userId, phoneE164: { not: phoneE164 } },
  })

  const binding = await prisma.whatsAppBinding.upsert({
    where: { phoneE164 },
    create: { phoneE164, userId, enabled },
    update: { userId, enabled },
  })

  // 反寫個人資料聯絡電話，方便身份識別與列表顯示
  if (enabled) {
    await mirrorPhoneToUserProfile(userId, phoneE164)
  }

  return { success: true as const, binding }
}

export async function listWhatsAppBindings() {
  const session = await getSession()
  if (!session?.isAdmin) return []

  try {
    return await prisma.whatsAppBinding.findMany({
      orderBy: { updatedAt: 'desc' },
      include: {
        user: { select: { id: true, roleName: true, email: true, isAdmin: true } },
      },
    })
  } catch {
    // 遷移尚未套用時避免管理頁崩潰
    return []
  }
}

export async function removeWhatsAppBinding(bindingId: string) {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }

  await prisma.whatsAppBinding.delete({ where: { id: bindingId } })
  return { success: true as const }
}

export type WhatsAppMessageLogDto = {
  id: string
  direction: string
  kind: string
  peer: string
  body: string
  status: string
  error: string | null
  messageId: string | null
  createdAt: string
}

/**
 * 管理員：進出訊息監測列表（新→舊）。
 */
export async function listWhatsAppMessageLogsAction(limit = 80): Promise<WhatsAppMessageLogDto[]> {
  const session = await getSession()
  if (!session?.isAdmin) return []
  try {
    const { listWhatsAppMessageLogs } = await import('@/lib/whatsapp/messageLog')
    const rows = await listWhatsAppMessageLogs(limit)
    return rows.map((r) => ({
      id: r.id,
      direction: r.direction,
      kind: r.kind,
      peer: r.peer,
      body: r.body,
      status: r.status,
      error: r.error,
      messageId: r.messageId,
      createdAt: r.createdAt.toISOString(),
    }))
  } catch {
    return []
  }
}

/**
 * 管理員：Whatappbot 健康狀態（不含 token）。GET /v1/health。
 */
export async function getWhatappbotGatewayStatus(): Promise<WhatappbotGatewayStatus> {
  const session = await getSession()
  if (!session?.isAdmin) {
    return {
      configured: false,
      inboundConfigured: false,
      provider: 'none',
      gatewayHost: null,
      healthOk: null,
      agentConnected: null,
    }
  }
  return fetchWhatappbotGatewayStatus()
}

/**
 * 管理員：把目前 SK11 白名單與提醒群組寫入 Whatappbot 路由。
 */
export async function publishWhatsAppGatewayRouting() {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }
  const result = await syncWhatappbotRouting()
  if (!result.ok) {
    return {
      success: false as const,
      error: result.error || t('whatsappRoutingPublishFail'),
    }
  }
  return {
    success: true as const,
    skipped: Boolean(result.skipped),
    warning: result.warning,
    skippedGroups: result.skippedGroups,
  }
}

export async function clearWhatsAppMessageLogsAction() {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session?.isAdmin) {
    return { success: false as const, error: t('unauthorized') }
  }
  try {
    const { clearWhatsAppMessageLogs } = await import('@/lib/whatsapp/messageLog')
    const count = await clearWhatsAppMessageLogs()
    revalidatePath('/admin')
    return { success: true as const, count }
  } catch (e: unknown) {
    return {
      success: false as const,
      error: e instanceof Error ? e.message : t('whatsappMonitorClearFail'),
    }
  }
}

