import type { OpsChannel, OpsOutcome, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export type WriteOpsLogInput = {
  channel: OpsChannel
  kind: string
  outcome: OpsOutcome
  narrative: string
  actorUserId?: string | null
  intent?: string | null
  path?: string | null
  metrics?: Record<string, unknown> | null
  refType?: string | null
  refId?: string | null
  occurredAt?: Date
}

/**
 * Fire-and-forget ops telemetry. Never throw to callers.
 * Strip secrets from narrative/metrics defensively.
 */
export function recordOpsInteraction(input: WriteOpsLogInput) {
  void writeOpsInteraction(input)
}

export async function writeOpsInteraction(input: WriteOpsLogInput) {
  try {
    const narrative = sanitizeNarrative(input.narrative)
    if (!narrative) return

    await prisma.opsInteractionLog.create({
      data: {
        channel: input.channel,
        kind: String(input.kind || 'UNKNOWN').slice(0, 80),
        outcome: input.outcome,
        narrative,
        actorUserId: input.actorUserId || null,
        intent: input.intent ? String(input.intent).slice(0, 80) : null,
        path: input.path ? String(input.path).slice(0, 200) : null,
        metrics: (input.metrics ?? undefined) as Prisma.InputJsonValue | undefined,
        refType: input.refType ? String(input.refType).slice(0, 80) : null,
        refId: input.refId ? String(input.refId).slice(0, 80) : null,
        occurredAt: input.occurredAt || new Date(),
      },
    })
  } catch (err) {
    console.error(
      '[ops-log]',
      err instanceof Error ? err.message : err
    )
  }
}

function sanitizeNarrative(raw: string) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim()
  // Drop obvious password payloads from accidental logging.
  s = s.replace(/(密碼|password|PW)\s*[:：]?\s*\S{4,}/gi, '$1：[已隱藏]')
  return s.slice(0, 500)
}
