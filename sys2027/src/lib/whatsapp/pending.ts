import { prisma } from '@/lib/prisma'

const PENDING_TTL_MS = 15 * 60 * 1000

export async function getPendingAction(address: string) {
  const row = await prisma.whatsAppPendingAction.findUnique({ where: { address } })
  if (!row) return null
  if (row.expiresAt.getTime() < Date.now()) {
    await prisma.whatsAppPendingAction.delete({ where: { id: row.id } }).catch(() => undefined)
    return null
  }
  return row
}

export async function setPendingAction(input: {
  address: string
  userId: string
  intent: string
  payload: unknown
  previewText: string
}) {
  const expiresAt = new Date(Date.now() + PENDING_TTL_MS)
  return prisma.whatsAppPendingAction.upsert({
    where: { address: input.address },
    create: {
      address: input.address,
      userId: input.userId,
      intent: input.intent,
      payload: input.payload as object,
      previewText: input.previewText,
      expiresAt,
    },
    update: {
      userId: input.userId,
      intent: input.intent,
      payload: input.payload as object,
      previewText: input.previewText,
      expiresAt,
    },
  })
}

export async function clearPendingAction(address: string) {
  await prisma.whatsAppPendingAction.deleteMany({ where: { address } })
}

export function isConfirmText(text: string) {
  const t = text.trim().toLowerCase()
  return ['確認', '确定', '確定', 'ok', 'yes', 'y', '好', '係', '是'].includes(t)
}

export function isCancelText(text: string) {
  const t = text.trim().toLowerCase()
  return ['取消', 'cancel', 'no', 'n', '唔好', '不要'].includes(t)
}
