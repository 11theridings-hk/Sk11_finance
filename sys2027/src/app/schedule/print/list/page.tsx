import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import {
  listScheduleHubItems,
  resolveScheduleHubRange,
  type ScheduleHubMode,
} from '@/lib/schedule-hub'
import { ScheduleListPrintDocument } from '@/components/ScheduleHubPrintDocuments'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import AutoDownloadPdf from '@/components/AutoDownloadPdf'
import PrintButton from '@/components/PrintButton'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function ScheduleListPrintPage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string
    month?: string
    from?: string
    to?: string
    months?: string
    autodownload?: string
  }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewProjects')) redirect('/')

  const sp = await searchParams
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
  const fileName = `schedule-list-${range.label}`.replace(/\s+/g, '-')

  return (
    <div className="space-y-4">
      <PrintTitle title={`工作列表 · ${range.label}`} />
      <AutoDownloadPdf
        enabled={sp.autodownload === '1'}
        quoteNumber={fileName}
        shellId="schedule-list-print-shell"
      />
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href="/schedule" className="text-sm font-medium text-zinc-600">
          ← 返回排程總覽
        </Link>
        <div className="flex flex-wrap gap-2">
          <QuoteDomPdfButton
            quoteNumber={fileName}
            shellId="schedule-list-print-shell"
            missingLabel="找不到列表內容"
          />
          <PrintButton />
        </div>
      </div>
      <div className="overflow-x-auto pb-2 [-webkit-overflow-scrolling:touch]">
        <ScheduleListPrintDocument label={range.label} items={items} />
      </div>
    </div>
  )
}
