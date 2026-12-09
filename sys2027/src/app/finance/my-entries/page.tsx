import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { canCreateLedger } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd, roundMoney } from '@/lib/money'
import { formatHkDate, hkStartOfDay } from '@/lib/working-days'

export const dynamic = 'force-dynamic'

function parseDateInput(raw: string | undefined, endOfDay: boolean) {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  const iso = endOfDay
    ? `${raw}T23:59:59.999+08:00`
    : `${raw}T00:00:00+08:00`
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

function defaultFromInput() {
  const d = new Date(hkStartOfDay().getTime() - 90 * 24 * 60 * 60 * 1000)
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' })
}

function todayInput() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' })
}

export default async function MyLedgerEntriesPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; type?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!canCreateLedger(session)) redirect('/finance')

  const sp = await searchParams
  const fromInput = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : defaultFromInput()
  const toInput = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : todayInput()
  const typeFilter =
    sp.type === 'INCOME' || sp.type === 'EXPENSE' ? sp.type : ''

  const fromDate = parseDateInput(fromInput, false)
  const toDate = parseDateInput(toInput, true)

  let dbError = ''
  let rows: {
    id: string
    type: 'INCOME' | 'EXPENSE'
    dateLabel: string
    amount: number
    category: string | null
    note: string | null
    project: { id: string; code: string; title: string } | null
  }[] = []
  let incomeTotal = 0
  let expenseTotal = 0

  try {
    const entries = await prisma.ledgerEntry.findMany({
      where: {
        createdById: session.userId,
        ...(fromDate || toDate
          ? {
              date: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
        ...(typeFilter ? { type: typeFilter } : {}),
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 500,
      include: {
        project: { select: { id: true, code: true, title: true } },
      },
    })

    for (const e of entries) {
      if (e.voidedAt) continue
      if (e.type === 'INCOME') incomeTotal += e.amount
      else expenseTotal += e.amount
    }
    incomeTotal = roundMoney(incomeTotal)
    expenseTotal = roundMoney(expenseTotal)

    rows = entries.map((e) => ({
      id: e.id,
      type: e.type,
      dateLabel: formatHkDate(e.date),
      amount: e.amount,
      category: e.category,
      note: e.voidedAt
        ? `${e.note ? `${e.note} · ` : ''}已撤銷${e.voidReason ? `：${e.voidReason}` : ''}`
        : e.note,
      project: e.project,
    }))
  } catch (error) {
    dbError = error instanceof Error ? error.message : 'database_unavailable'
  }

  const printQs = new URLSearchParams()
  printQs.set('from', fromInput)
  printQs.set('to', toInput)
  if (typeFilter) printQs.set('type', typeFilter)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">我的帳目</h1>
          <p className="mt-1 text-sm text-zinc-500">
            只顯示你建立的 Ledger 入帳；可篩選日期並產生列表。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/finance"
            className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-700"
          >
            ← 返回財務
          </Link>
          <Link
            href={`/finance/my-entries/print?${printQs.toString()}`}
            className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white"
          >
            產生列表
          </Link>
        </div>
      </div>

      <form className="flex flex-wrap items-end gap-3 rounded-2xl border border-zinc-200 bg-white p-4">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-zinc-500">由</span>
          <input
            type="date"
            name="from"
            defaultValue={fromInput}
            className="rounded-xl border border-zinc-200 px-3 py-2"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-zinc-500">至</span>
          <input
            type="date"
            name="to"
            defaultValue={toInput}
            className="rounded-xl border border-zinc-200 px-3 py-2"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-zinc-500">類型</span>
          <select
            name="type"
            defaultValue={typeFilter}
            className="rounded-xl border border-zinc-200 px-3 py-2"
          >
            <option value="">全部</option>
            <option value="INCOME">收入</option>
            <option value="EXPENSE">支出</option>
          </select>
        </label>
        <button
          type="submit"
          className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white"
        >
          篩選
        </button>
      </form>

      {dbError ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          資料庫尚未就緒：{dbError}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                我的收入
              </div>
              <div className="mt-1 text-lg font-semibold text-zinc-900">
                {formatHkd(incomeTotal)}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                我的支出
              </div>
              <div className="mt-1 text-lg font-semibold text-zinc-900">
                {formatHkd(expenseTotal)}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                筆數
              </div>
              <div className="mt-1 text-lg font-semibold text-zinc-900">{rows.length}</div>
            </div>
          </div>

          <section className="rounded-2xl border border-zinc-200 bg-white p-4">
            {rows.length === 0 ? (
              <p className="text-sm text-zinc-500">此期間沒有你建立的帳目</p>
            ) : (
              <ul className="divide-y divide-zinc-100 text-sm">
                {rows.map((e) => (
                  <li
                    key={e.id}
                    className="flex flex-wrap items-start justify-between gap-2 py-3"
                  >
                    <div>
                      <div className="font-medium text-zinc-900">
                        {e.type === 'INCOME' ? '收入' : '支出'} · {e.category || '—'}
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-500">
                        {e.dateLabel}
                        {e.project ? (
                          <>
                            {' · '}
                            <Link href={`/projects/${e.project.id}`} className="underline">
                              {e.project.code}
                            </Link>
                            {` ${e.project.title}`}
                          </>
                        ) : (
                          ' · 公司恆常'
                        )}
                        {e.note ? ` · ${e.note}` : ''}
                      </div>
                    </div>
                    <div className="font-semibold text-zinc-900">{formatHkd(e.amount)}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
