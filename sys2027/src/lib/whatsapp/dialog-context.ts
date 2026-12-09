import { prisma } from '@/lib/prisma'

const CONTEXT_TTL_MS = 30 * 60 * 1000
const MAX_TURNS = 8

export type DialogTurn = {
  role: 'user' | 'assistant'
  text: string
  intent?: string
  at: string
}

function sanitizeText(raw: string) {
  return String(raw || '')
    .replace(/(密碼|password|PW)\s*[:：]?\s*\S{4,}/gi, '$1：[已隱藏]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280)
}

export async function getDialogTurns(address: string): Promise<DialogTurn[]> {
  const row = await prisma.whatsAppDialogContext.findUnique({ where: { address } })
  if (!row) return []
  if (row.expiresAt.getTime() < Date.now()) {
    await prisma.whatsAppDialogContext.delete({ where: { address } }).catch(() => undefined)
    return []
  }
  const turns = Array.isArray(row.turnsJson) ? (row.turnsJson as DialogTurn[]) : []
  return turns.filter((t) => t && (t.role === 'user' || t.role === 'assistant') && t.text)
}

export async function appendDialogTurns(input: {
  address: string
  userId: string
  turns: Array<{ role: 'user' | 'assistant'; text: string; intent?: string }>
}) {
  try {
    const prev = await getDialogTurns(input.address)
    const next: DialogTurn[] = [
      ...prev,
      ...input.turns.map((t) => ({
        role: t.role,
        text: sanitizeText(t.text),
        intent: t.intent,
        at: new Date().toISOString(),
      })),
    ]
      .filter((t) => t.text)
      .slice(-MAX_TURNS)

    const expiresAt = new Date(Date.now() + CONTEXT_TTL_MS)
    await prisma.whatsAppDialogContext.upsert({
      where: { address: input.address },
      create: {
        address: input.address,
        userId: input.userId,
        turnsJson: next,
        expiresAt,
      },
      update: {
        userId: input.userId,
        turnsJson: next,
        expiresAt,
      },
    })
  } catch (err) {
    console.error('[wa-dialog-context]', err instanceof Error ? err.message : err)
  }
}

export function formatDialogForPrompt(turns: DialogTurn[]) {
  if (!turns.length) return ''
  return turns
    .map((t) => {
      const who = t.role === 'user' ? '用戶' : '系統'
      const intent = t.intent ? `（intent=${t.intent}）` : ''
      return `${who}${intent}：${t.text}`
    })
    .join('\n')
}
