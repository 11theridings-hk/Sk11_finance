import { prisma } from '@/lib/prisma'

export type OpsPeriodStats = {
  periodStart: string
  periodEnd: string
  total: number
  byChannel: Record<string, number>
  byOutcome: Record<string, number>
  byKind: Array<{ kind: string; count: number }>
  byIntent: Array<{ intent: string; count: number }>
  unknownRate: number
  needInfoRate: number
  cancelRate: number
  waShare: number
  sampleNarratives: Array<{
    occurredAt: string
    channel: string
    kind: string
    outcome: string
    intent: string | null
    narrative: string
  }>
}

function rate(part: number, total: number) {
  if (!total) return 0
  return Math.round((part / total) * 1000) / 10
}

export async function aggregateOpsPeriod(opts: {
  periodStart: Date
  periodEnd: Date
  sampleLimit?: number
}): Promise<OpsPeriodStats> {
  const { periodStart, periodEnd } = opts
  const sampleLimit = opts.sampleLimit ?? 40

  const rows = await prisma.opsInteractionLog.findMany({
    where: {
      occurredAt: { gte: periodStart, lt: periodEnd },
    },
    orderBy: { occurredAt: 'desc' },
    select: {
      occurredAt: true,
      channel: true,
      kind: true,
      outcome: true,
      intent: true,
      narrative: true,
    },
  })

  const byChannel: Record<string, number> = {}
  const byOutcome: Record<string, number> = {}
  const kindMap = new Map<string, number>()
  const intentMap = new Map<string, number>()

  for (const row of rows) {
    byChannel[row.channel] = (byChannel[row.channel] || 0) + 1
    byOutcome[row.outcome] = (byOutcome[row.outcome] || 0) + 1
    kindMap.set(row.kind, (kindMap.get(row.kind) || 0) + 1)
    if (row.intent) {
      intentMap.set(row.intent, (intentMap.get(row.intent) || 0) + 1)
    }
  }

  const total = rows.length
  const unknown = byOutcome.UNKNOWN || 0
  const needInfo = byOutcome.NEED_INFO || 0
  const cancelled = byOutcome.CANCELLED || 0
  const wa = byChannel.WHATSAPP || 0

  const byKind = [...kindMap.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20)

  const byIntent = [...intentMap.entries()]
    .map(([intent, count]) => ({ intent, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20)

  // Prefer friction samples, then recent OK.
  const friction = rows.filter((r) =>
    ['UNKNOWN', 'NEED_INFO', 'FAILED', 'FORBIDDEN', 'CANCELLED'].includes(r.outcome)
  )
  const samples = [...friction, ...rows]
    .filter((r, i, arr) => arr.findIndex((x) => x.narrative === r.narrative && x.occurredAt === r.occurredAt) === i)
    .slice(0, sampleLimit)
    .map((r) => ({
      occurredAt: r.occurredAt.toISOString(),
      channel: r.channel,
      kind: r.kind,
      outcome: r.outcome,
      intent: r.intent,
      narrative: r.narrative,
    }))

  return {
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    total,
    byChannel,
    byOutcome,
    byKind,
    byIntent,
    unknownRate: rate(unknown, total),
    needInfoRate: rate(needInfo, total),
    cancelRate: rate(cancelled, total),
    waShare: rate(wa, total),
    sampleNarratives: samples,
  }
}
