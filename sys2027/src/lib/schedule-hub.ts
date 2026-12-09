import { prisma } from '@/lib/prisma'
import { scheduleKindLabel } from '@/lib/schedule'

export type ScheduleHubMode = 'month' | 'range' | 'ahead'

export type ScheduleHubItem = {
  id: string
  kind: string
  kindLabel: string
  title: string
  location: string | null
  notes: string | null
  startsAt: Date
  endsAt: Date | null
  completedAt: Date | null
  attachmentCount: number
  project: {
    id: string
    code: string
    title: string
    status: string
  } | null
}

function hkParts(d: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00'
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
  }
}

/** Start of calendar day in HKT as UTC Date. */
export function hkDayStart(year: number, month: number, day: number) {
  return new Date(
    `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T00:00:00+08:00`
  )
}

export function hkMonthRange(year: number, month: number) {
  const from = hkDayStart(year, month, 1)
  const nextMonth = month === 12 ? 1 : month + 1
  const nextYear = month === 12 ? year + 1 : year
  const to = hkDayStart(nextYear, nextMonth, 1)
  return { from, to }
}

export function parseYmd(raw: string | null | undefined) {
  const m = String(raw || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }
}

export function resolveScheduleHubRange(opts: {
  mode: ScheduleHubMode
  month?: string | null // YYYY-MM
  from?: string | null
  to?: string | null
  monthsAhead?: number
  now?: Date
}) {
  const now = opts.now || new Date()
  const today = hkParts(now)

  if (opts.mode === 'month') {
    const ym = String(opts.month || '').match(/^(\d{4})-(\d{2})$/)
    const year = ym ? Number(ym[1]) : today.year
    const month = ym ? Number(ym[2]) : today.month
    const { from, to } = hkMonthRange(year, month)
    return {
      mode: 'month' as const,
      from,
      to,
      label: `${year}年${month}月`,
      year,
      month,
    }
  }

  if (opts.mode === 'range') {
    const a = parseYmd(opts.from) || { year: today.year, month: today.month, day: today.day }
    const b = parseYmd(opts.to) || a
    let from = hkDayStart(a.year, a.month, a.day)
    let toExclusive = hkDayStart(b.year, b.month, b.day)
    // inclusive end day → next day start
    toExclusive = new Date(toExclusive.getTime() + 24 * 60 * 60 * 1000)
    if (toExclusive <= from) {
      toExclusive = new Date(from.getTime() + 24 * 60 * 60 * 1000)
    }
    return {
      mode: 'range' as const,
      from,
      to: toExclusive,
      label: `${opts.from || ''} ~ ${opts.to || ''}`,
      year: a.year,
      month: a.month,
    }
  }

  const n = Math.min(24, Math.max(1, Number(opts.monthsAhead) || 3))
  const from = hkDayStart(today.year, today.month, today.day)
  const endMonth = today.month + n
  const endYear = today.year + Math.floor((endMonth - 1) / 12)
  const month = ((endMonth - 1) % 12) + 1
  const to = hkDayStart(endYear, month, 1)
  return {
    mode: 'ahead' as const,
    from,
    to,
    label: `今日起未來 ${n} 個月`,
    year: today.year,
    month: today.month,
    monthsAhead: n,
  }
}

export async function listScheduleHubItems(from: Date, to: Date): Promise<ScheduleHubItem[]> {
  const rows = await prisma.scheduleItem.findMany({
    where: {
      startsAt: { gte: from, lt: to },
    },
    include: {
      project: { select: { id: true, code: true, title: true, status: true } },
      _count: { select: { attachments: true } },
    },
    orderBy: [{ startsAt: 'asc' }, { sortOrder: 'asc' }],
  })

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    kindLabel: scheduleKindLabel(row.kind),
    title: row.title,
    location: row.location,
    notes: row.notes,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    completedAt: row.completedAt,
    attachmentCount: row._count.attachments,
    project: row.project,
  }))
}

export function groupScheduleByHkDay(items: ScheduleHubItem[]) {
  const map = new Map<string, ScheduleHubItem[]>()
  for (const item of items) {
    const p = hkParts(item.startsAt)
    const key = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
    const list = map.get(key) || []
    list.push(item)
    map.set(key, list)
  }
  return map
}

export function calendarCellsForMonth(year: number, month: number) {
  const first = hkDayStart(year, month, 1)
  const sun0 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Hong_Kong', weekday: 'short' }).format(first)
  )
  const startPad = sun0 < 0 ? 0 : sun0
  const next = month === 12 ? hkDayStart(year + 1, 1, 1) : hkDayStart(year, month + 1, 1)
  const dim = Math.round((next.getTime() - first.getTime()) / (24 * 60 * 60 * 1000))

  const cells: Array<{ date: string | null; day: number | null }> = []
  for (let i = 0; i < startPad; i++) cells.push({ date: null, day: null })
  for (let d = 1; d <= dim; d++) {
    cells.push({
      day: d,
      date: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    })
  }
  while (cells.length % 7 !== 0) cells.push({ date: null, day: null })
  return cells
}

export { hkParts }
