import { prisma } from '@/lib/prisma'
import { sendTextMessage } from '@/lib/whatsapp/gateway'
import { polishWhatsAppReply } from '@/lib/whatsapp/ai/polish'

export type DigestDispatchResult = {
  key: string
  status: 'already' | 'sent' | 'failed' | 'skipped'
  error?: string
}

/** Idempotent WhatsApp text send with ReminderDispatchLog. */
export async function dispatchWhatsAppReminder(opts: {
  idempotencyKey: string
  eventType: string
  targetAddress: string
  text: string
  projectId?: string | null
  scheduleItemId?: string | null
  receivableId?: string | null
}): Promise<DigestDispatchResult> {
  const existing = await prisma.reminderDispatchLog.findUnique({
    where: { idempotencyKey: opts.idempotencyKey },
  })
  if (existing) return { key: opts.idempotencyKey, status: 'already' }

  const log = await prisma.reminderDispatchLog.create({
    data: {
      idempotencyKey: opts.idempotencyKey,
      eventType: opts.eventType,
      targetAddress: opts.targetAddress,
      text: opts.text,
      status: 'QUEUED',
      projectId: opts.projectId ?? null,
      scheduleItemId: opts.scheduleItemId ?? null,
      receivableId: opts.receivableId ?? null,
      channel: 'WHATSAPP',
      provider: 'whatsapp_gateway',
    },
  })

  try {
    if (!process.env.WA_PROJECT_TOKEN?.trim()) {
      await prisma.reminderDispatchLog.update({
        where: { id: log.id },
        data: { status: 'SKIPPED', error: 'WA_PROJECT_TOKEN missing' },
      })
      return { key: opts.idempotencyKey, status: 'skipped', error: 'WA_PROJECT_TOKEN missing' }
    }

    const polished = await polishWhatsAppReply(opts.text)
    const sent = await sendTextMessage({
      to: opts.targetAddress,
      text: polished,
      idempotencyKey: opts.idempotencyKey,
      priority: 'system',
    })
    const messageId =
      sent.json && typeof sent.json === 'object' && 'id' in sent.json
        ? String((sent.json as { id: string }).id)
        : null
    await prisma.reminderDispatchLog.update({
      where: { id: log.id },
      data: {
        status: sent.ok ? 'SENT' : 'FAILED',
        gatewayMessageId: messageId,
        error: sent.ok ? null : JSON.stringify(sent.json),
      },
    })
    return { key: opts.idempotencyKey, status: sent.ok ? 'sent' : 'failed' }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'send_failed'
    await prisma.reminderDispatchLog.update({
      where: { id: log.id },
      data: { status: 'FAILED', error: message },
    })
    return { key: opts.idempotencyKey, status: 'failed', error: message }
  }
}

/** Enabled WhatsApp USER targets whose linked user has one of the given roles. */
export async function listWhatsAppTargetsByRoles(roles: Array<'ADMIN' | 'FINANCE' | 'QUOTER' | 'UPDATER'>) {
  const targets = await prisma.whatsAppTarget.findMany({
    where: { enabled: true, kind: 'USER', userId: { not: null } },
    take: 120,
  })
  const userIds = targets.map((t) => t.userId!).filter(Boolean)
  if (!userIds.length) return [] as Array<{ address: string; userId: string; role: string }>

  const users = await prisma.user.findMany({
    where: { id: { in: userIds }, role: { in: roles } },
    select: { id: true, role: true },
  })
  const byId = new Map(users.map((u) => [u.id, u]))
  return targets
    .filter((t) => t.userId && byId.has(t.userId))
    .map((t) => {
      const u = byId.get(t.userId!)!
      return { address: t.address, userId: u.id, role: u.role }
    })
}
