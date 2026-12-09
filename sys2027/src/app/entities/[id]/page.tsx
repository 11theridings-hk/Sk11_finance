import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { listEntityLedgerEntries } from '@/lib/entities'
import { formatHkd } from '@/lib/money'
import { formatHkDate } from '@/lib/working-days'
import { prisma } from '@/lib/prisma'
import { updateEntity } from '@/app/actions/entities'
import EntityEditForm from '@/components/EntityEditForm'
import EntityDocumentsPanel from '@/components/EntityDocumentsPanel'

export const dynamic = 'force-dynamic'

export default async function EntityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewEntities')) redirect('/')

  const { id } = await params
  const canManage = can(session, 'manageEntities')

  let data: Awaited<ReturnType<typeof listEntityLedgerEntries>>
  try {
    data = await listEntityLedgerEntries(id, { take: 120 })
  } catch {
    notFound()
  }

  const { entity, rows, incomeTotal, expenseTotal, openPayableTotal } = data

  const attachmentRows = await prisma.attachment.findMany({
    where: { entityId: id },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      fileUrl: true,
      fileName: true,
      sourceName: true,
      size: true,
      createdAt: true,
    },
  })
  const documents = attachmentRows.map((a) => ({
    id: a.id,
    fileUrl: a.fileUrl,
    fileName: a.fileName,
    sourceName: a.sourceName,
    size: a.size,
    createdAtLabel: formatHkDate(a.createdAt),
  }))

  async function save(formData: FormData) {
    'use server'
    await updateEntity(id, formData)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">實體</p>
          <h1 className="text-xl font-semibold text-zinc-900">
            {entity.name}
            {entity.code ? (
              <span className="ml-2 text-sm font-medium text-zinc-500">{entity.code}</span>
            ) : null}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {entity.bindings.length === 0
              ? '尚未掛鉤 L1；請到財務分類設置綁定後，相關帳目會出現在此。'
              : entity.bindings
                  .map(
                    (b) =>
                      `${b.ledgerType === 'INCOME' ? '收入' : '支出'} L1「${b.l1Name}」`
                  )
                  .join(' · ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/entities"
            className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-700"
          >
            ← 列表
          </Link>
          <Link
            href={`/entities/${id}/finance-report`}
            className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white"
          >
            產生財務報告
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">收入</div>
          <div className="mt-1 text-lg font-semibold">{formatHkd(incomeTotal)}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">支出</div>
          <div className="mt-1 text-lg font-semibold">{formatHkd(expenseTotal)}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">結餘</div>
          <div className="mt-1 text-lg font-semibold">
            {formatHkd(incomeTotal - expenseTotal)}
          </div>
          {openPayableTotal > 0 ? (
            <p className="mt-1 text-xs text-amber-800">
              未付應付 {formatHkd(openPayableTotal)}
            </p>
          ) : null}
        </div>
      </div>

      {canManage ? (
        <EntityEditForm
          action={save}
          initial={{
            name: entity.name,
            code: entity.code || '',
            note: entity.note || '',
            status: entity.status,
          }}
        />
      ) : null}

      <EntityDocumentsPanel entityId={id} documents={documents} canManage={canManage} />

      <section className="rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-zinc-900">近期收支</h2>
        <p className="mt-1 text-xs text-zinc-500">依掛鉤 L1 路徑歸屬；最多顯示 120 筆。</p>
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">尚無符合的帳目</p>
        ) : (
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {rows.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div>
                  <div className="font-medium text-zinc-900">
                    {e.type === 'INCOME' ? '收入' : '支出'} · {e.category || '—'}
                    {e.isPayable && !e.payablePaidAtLabel ? (
                      <span className="ml-2 text-xs font-semibold text-amber-800">應付</span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {e.dateLabel}
                    {e.project ? ` · ${e.project.code}` : ''}
                    {e.note ? ` · ${e.note}` : ''}
                  </div>
                </div>
                <div className="font-semibold text-zinc-900">{formatHkd(e.amount)}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
