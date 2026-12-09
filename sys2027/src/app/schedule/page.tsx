import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import {
  listScheduleHubItems,
  resolveScheduleHubRange,
  type ScheduleHubMode,
} from '@/lib/schedule-hub'
import ScheduleHubClient from '@/components/ScheduleHubClient'
import { hkParts } from '@/lib/schedule-hub'

export const dynamic = 'force-dynamic'

export default async function ScheduleHubPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string
    mode?: string
    month?: string
    from?: string
    to?: string
    months?: string
  }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewProjects')) redirect('/')

  const sp = await searchParams
  const view = sp.view === 'calendar' ? 'calendar' : 'list'
  const mode = (['month', 'range', 'ahead'].includes(String(sp.mode))
    ? sp.mode
    : 'month') as ScheduleHubMode

  const range = resolveScheduleHubRange({
    mode,
    month: sp.month,
    from: sp.from,
    to: sp.to,
    monthsAhead: Number(sp.months) || 3,
  })

  const items = await listScheduleHubItems(range.from, range.to)
  const today = hkParts(new Date())
  const monthParam =
    sp.month ||
    `${range.year}-${String(range.month).padStart(2, '0')}`
  const fromParam =
    sp.from ||
    `${today.year}-${String(today.month).padStart(2, '0')}-${String(today.day).padStart(2, '0')}`
  const toParam = sp.to || fromParam
  const monthsAhead = 'monthsAhead' in range ? range.monthsAhead || 3 : Number(sp.months) || 3

  const q = new URLSearchParams()
  q.set('mode', range.mode)
  if (range.mode === 'month') q.set('month', monthParam)
  if (range.mode === 'range') {
    q.set('from', fromParam)
    q.set('to', toParam)
  }
  if (range.mode === 'ahead') q.set('months', String(monthsAhead))

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">工作排程總覽</h1>
        <p className="mt-1 text-sm text-zinc-500">
          全站項目工作：列表／月曆（TimeTree 式）。可按月、期間、未來 N 月篩選，並匯出 PDF。
        </p>
      </div>
      <ScheduleHubClient
        view={view}
        mode={range.mode}
        label={range.label}
        year={range.year}
        month={range.month}
        monthParam={monthParam}
        fromParam={fromParam}
        toParam={toParam}
        monthsAhead={monthsAhead}
        printListHref={`/schedule/print/list?${q.toString()}`}
        printCalendarHref={`/schedule/print/calendar?${q.toString()}`}
        items={items.map((item) => ({
          ...item,
          startsAt: item.startsAt.toISOString(),
          endsAt: item.endsAt ? item.endsAt.toISOString() : null,
          completedAt: item.completedAt ? item.completedAt.toISOString() : null,
          attachmentCount: item.attachmentCount,
        }))}
      />
    </div>
  )
}
