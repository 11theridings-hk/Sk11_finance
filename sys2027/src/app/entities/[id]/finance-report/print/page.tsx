import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { requireModule } from '@/lib/modules'
import { parseCompanyFinancePeriod } from '@/lib/company-finance-report'
import { buildEntityFinanceReport } from '@/lib/entities'
import EntityFinanceReportLive from '@/components/EntityFinanceReportLive'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function EntityFinanceReportPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    mode?: string
    year?: string
    month?: string
    from?: string
    to?: string
  }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewEntities')) redirect('/')
  await requireModule('entities')

  const { id } = await params
  const sp = await searchParams

  let period
  try {
    period = parseCompanyFinancePeriod(sp)
  } catch (err) {
    const msg = err instanceof Error ? err.message : '期間無效'
    return (
      <div className="space-y-4">
        <p className="text-sm text-red-700">{msg}</p>
        <Link
          href={`/entities/${id}/finance-report`}
          className="text-sm font-semibold underline"
        >
          ← 返回重選
        </Link>
      </div>
    )
  }

  let data
  try {
    data = await buildEntityFinanceReport(id, period)
  } catch {
    notFound()
  }

  return (
    <div className="space-y-4">
      <PrintTitle title={`實體財務報表 · ${data.entity.name} · ${data.periodLabel}`} />
      <div className="no-print flex flex-wrap gap-2">
        <Link
          href={`/entities/${id}/finance-report`}
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回期間選擇
        </Link>
        <Link
          href={`/entities/${id}`}
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          實體詳情
        </Link>
      </div>
      <EntityFinanceReportLive data={data} />
    </div>
  )
}
