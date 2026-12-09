import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { resolveProjectOpsRoute } from '@/lib/whatsapp/ops-routing'
import { hkParts } from '@/lib/schedule-hub'
import { scheduleKindLabel } from '@/lib/schedule'
import { appPath } from '@/lib/app-url'
import { dispatchWhatsAppReminder, type DigestDispatchResult } from './dispatch-whatsapp'

/** Default: remind from calendar day of start through 7 days before (inclusive window = today … today+7). */
export const SCHEDULE_PREVIEW_DAYS = 7

export type ScheduleDigestResult = DigestDispatchResult

function dayKeyFromDate(d: Date) {
  const hp = hkParts(d)
  return `${hp.year}-${String(hp.month).padStart(2, '0')}-${String(hp.day).padStart(2, '0')}`
}

function hkDayStart(dayKey: string) {
  return new Date(`${dayKey}T00:00:00+08:00`)
}

function previewWindow(now: Date, previewDays = SCHEDULE_PREVIEW_DAYS) {
  const dayKey = dayKeyFromDate(now)
  const start = hkDayStart(dayKey)
  const endExclusive = new Date(start.getTime() + (previewDays + 1) * 24 * 60 * 60 * 1000)
  const endKey = dayKeyFromDate(new Date(endExclusive.getTime() - 60_000))
  return { dayKey, start, endExclusive, endKey, previewDays }
}

function formatItemLine(item: { startsAt: Date; kind: string; title: string; location: string | null }) {
  const t = hkParts(item.startsAt)
  const hm = `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`
  return `· ${hm} ${scheduleKindLabel(item.kind)} ${item.title}${item.location ? ` @ ${item.location}` : ''}`
}

/**
 * Daily group ops digest: incomplete schedule items starting within the next N days
 * (default 7 = D-7 工作預告), routed to project WhatsApp group (fallback: company default).
 *
 * Not yet covered here (later phases): event-driven 排程變更 / 日誌更新 notifications.
 */
export async function runScheduleDigestPass(opts?: {
  forceDigestKey?: string
  previewDays?: number
}) {
  const now = new Date()
  const previewDays = opts?.previewDays ?? SCHEDULE_PREVIEW_DAYS
  const { dayKey, start, endExclusive, endKey } = previewWindow(now, previewDays)
  const digestSuffix = opts?.forceDigestKey || dayKey

  const items = await prisma.scheduleItem.findMany({
    where: {
      completedAt: null,
      startsAt: { gte: start, lt: endExclusive },
      project: { status: { in: ['ACTIVE', 'ON_HOLD'] } },
    },
    include: {
      project: { select: { id: true, code: true, title: true } },
    },
    orderBy: { startsAt: 'asc' },
    take: 400,
  })

  const byProject = new Map<string, typeof items>()
  for (const item of items) {
    if (!item.projectId) continue
    const list = byProject.get(item.projectId) || []
    list.push(item)
    byProject.set(item.projectId, list)
  }

  const results: ScheduleDigestResult[] = []
  let routed = 0
  let skippedNoGroup = 0

  for (const [projectId, projectItems] of byProject) {
    const route = await resolveProjectOpsRoute(projectId)
    if (route.kind === 'none') {
      skippedNoGroup += 1
      continue
    }
    routed += 1

    const byDay = new Map<string, typeof projectItems>()
    for (const item of projectItems) {
      const key = dayKeyFromDate(item.startsAt)
      const list = byDay.get(key) || []
      list.push(item)
      byDay.set(key, list)
    }

    const lines: string[] = [
      route.kind === 'default_group'
        ? `【工作預告 D-${previewDays} · ${route.projectCode} ${route.projectTitle}】`
        : `【工作預告 D-${previewDays}】`,
      route.kind === 'project_group' ? `${route.projectCode} ${route.projectTitle}` : null,
      `範圍：${dayKey} ～ ${endKey}（未完成工作）`,
      '',
    ].filter((x): x is string => Boolean(x))

    const dayKeys = [...byDay.keys()].sort()
    for (const dk of dayKeys) {
      const dayItems = byDay.get(dk) || []
      const label = dk === dayKey ? `今日（${dk}）` : dk
      lines.push(label)
      for (const item of dayItems.slice(0, 12)) {
        lines.push(formatItemLine(item))
      }
      if (dayItems.length > 12) lines.push(`…另有 ${dayItems.length - 12} 項`)
      lines.push('')
    }

    lines.push(`排程：${appPath('/schedule')}`)
    lines.push(`項目：${appPath(`/projects/${projectId}`)}`)

    results.push(
      await dispatchWhatsAppReminder({
        idempotencyKey: `schedule:digest:d${previewDays}:${digestSuffix}:${projectId}:${route.address}`,
        eventType: 'SCHEDULE_DUE',
        targetAddress: route.address,
        text: lines.filter(Boolean).join('\n'),
        projectId,
      })
    )
  }

  return {
    ok: true as const,
    previewDays,
    itemCount: items.length,
    projectCount: byProject.size,
    routedProjectCount: routed,
    skippedNoGroup,
    results,
    runId: randomUUID().slice(0, 8),
  }
}
