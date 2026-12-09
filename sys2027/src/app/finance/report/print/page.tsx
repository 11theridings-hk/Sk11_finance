import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import {
  buildCompanyFinanceReport,
  parseCompanyFinancePeriod,
} from '@/lib/company-finance-report'
import CompanyFinanceReportLive from '@/components/CompanyFinanceReportLive'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function CompanyFinanceReportPrintPage({
  searchParams,
}: {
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
  if (!can(session, 'viewFinance')) redirect('/finance')

  const sp = await searchParams
  let period
  try {
    period = parseCompanyFinancePeriod(sp)
  } catch (err) {
    const msg = err instanceof Error ? err.message : '期間無效'
    return (
      <div className="space-y-4">
        <p className="text-sm text-red-700">{msg}</p>
        <Link href="/finance/report" className="text-sm font-semibold underline">
          ← 返回重選
        </Link>
      </div>
    )
  }

  const data = await buildCompanyFinanceReport(period)

  return (
    <div className="space-y-4">
      <PrintTitle title={`公司財務報表 · ${data.periodLabel}`} />
      <div className="no-print">
        <Link
          href="/finance/report"
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回期間選擇
        </Link>
      </div>
      <CompanyFinanceReportLive data={data} />
    </div>
  )
}
