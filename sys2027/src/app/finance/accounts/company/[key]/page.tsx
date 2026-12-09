import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import {
  decodeCompanyNameKey,
  loadCompanyNameArStatement,
} from '@/lib/customer-ar'
import CustomerArPanel from '@/components/CustomerArPanel'
import PaymentBatchForm from '@/components/PaymentBatchForm'

export const dynamic = 'force-dynamic'

export default async function FinanceCompanyArPage({
  params,
}: {
  params: Promise<{ key: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewFinance')) redirect('/finance')

  const { key } = await params
  const companyQuery = decodeCompanyNameKey(key)
  const data = await loadCompanyNameArStatement(companyQuery)
  if (!data) notFound()

  const canCollect = can(session, 'manageFinance')
  const formProjects = data.projects.map((p) => ({
    projectId: p.projectId,
    code: p.code,
    title: p.title,
    remaining: p.remaining,
    installments: p.installments.map((i) => ({
      id: i.id,
      label: i.label,
      remaining: i.remaining,
      dueDateLabel: i.dueDateLabel,
    })),
  }))

  return (
    <div className="space-y-4">
      <div>
        <Link href="/finance/accounts" className="text-sm font-medium text-zinc-600">
          ← 客戶應收查詢
        </Link>
        <h1 className="mt-2 text-xl font-semibold text-zinc-900">{data.title}</h1>
        <p className="mt-1 text-sm text-zinc-500">
          聯絡人資料內公司名稱彙總（非本公司設定）
        </p>
      </div>

      <CustomerArPanel
        data={data}
        statementHref={`/finance/accounts/company/${key}/statement/print`}
        paymentNoticeHref={`/finance/accounts/company/${key}/payment-notice/print`}
        reconciliationHref={`/finance/accounts/company/${key}/reconciliation/print`}
        collectHref={canCollect ? '#collect' : undefined}
        showContacts
      />

      {canCollect ? (
        <section id="collect" className="rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-zinc-900">整筆收款分拆（此公司名稱）</h2>
          <p className="mt-1 text-xs text-zinc-500">
            範圍為所有掛此公司名稱聯絡人的項目。付款方記錄為公司名稱。
          </p>
          <div className="mt-3">
            <PaymentBatchForm
              projects={formProjects}
              payerCompanyName={data.companyName}
            />
          </div>
        </section>
      ) : null}
    </div>
  )
}
