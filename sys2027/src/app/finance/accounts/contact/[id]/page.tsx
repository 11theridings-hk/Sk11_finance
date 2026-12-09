import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { loadContactArStatement } from '@/lib/customer-ar'
import CustomerArPanel from '@/components/CustomerArPanel'
import PaymentBatchForm from '@/components/PaymentBatchForm'

export const dynamic = 'force-dynamic'

export default async function FinanceContactArPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewFinance')) redirect('/finance')

  const { id } = await params
  const data = await loadContactArStatement(id)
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
        <p className="mt-1 text-sm text-zinc-500">{data.subtitle}</p>
        <p className="mt-1 text-xs text-zinc-500">
          <Link href={`/contacts/${id}`} className="underline">
            編輯聯絡人
          </Link>
        </p>
      </div>

      <CustomerArPanel
        data={data}
        statementHref={`/finance/accounts/contact/${id}/statement/print`}
        paymentNoticeHref={`/finance/accounts/contact/${id}/payment-notice/print`}
        reconciliationHref={`/finance/accounts/contact/${id}/reconciliation/print`}
        collectHref={canCollect ? '#collect' : undefined}
      />

      {canCollect ? (
        <section id="collect" className="rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-zinc-900">整筆收款分拆</h2>
          <p className="mt-1 text-xs text-zinc-500">
            客戶常付整數、跨多項目一次過付。可 FIFO 或人手分到期數。
          </p>
          <div className="mt-3">
            <PaymentBatchForm projects={formProjects} payerCustomerId={id} />
          </div>
        </section>
      ) : null}
    </div>
  )
}
