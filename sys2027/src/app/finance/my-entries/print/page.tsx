import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { canCreateLedger } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd, roundMoney } from '@/lib/money'
import { formatHkDate } from '@/lib/working-days'
import PrintTitle from '@/components/PrintTitle'
import MyLedgerEntriesPrintLive from '@/components/MyLedgerEntriesPrintLive'

export const dynamic = 'force-dynamic'

function parseDateInput(raw: string | undefined, endOfDay: boolean) {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  const iso = endOfDay
    ? `${raw}T23:59:59.999+08:00`
    : `${raw}T00:00:00+08:00`
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

export default async function MyLedgerEntriesPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; type?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!canCreateLedger(session)) redirect('/finance')

  const sp = await searchParams
  const fromInput = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : ''
  const toInput = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : ''
  const typeFilter =
    sp.type === 'INCOME' || sp.type === 'EXPENSE' ? sp.type : ''

  const fromDate = parseDateInput(fromInput || undefined, false)
  const toDate = parseDateInput(toInput || undefined, true)

  const entries = await prisma.ledgerEntry.findMany({
    where: {
      voidedAt: null,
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
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    take: 1000,
    include: {
      project: { select: { code: true, title: true } },
    },
  })

  let incomeTotal = 0
  let expenseTotal = 0
  for (const e of entries) {
    if (e.type === 'INCOME') incomeTotal += e.amount
    else expenseTotal += e.amount
  }

  const issuedAtIso = new Date().toISOString()
  const periodLabel =
    fromInput || toInput
      ? `${fromInput || '—'} ～ ${toInput || '—'}`
      : '全部日期'
  const typeLabel =
    typeFilter === 'INCOME' ? '收入' : typeFilter === 'EXPENSE' ? '支出' : '全部類型'

  const backQs = new URLSearchParams()
  if (fromInput) backQs.set('from', fromInput)
  if (toInput) backQs.set('to', toInput)
  if (typeFilter) backQs.set('type', typeFilter)

  return (
    <div className="space-y-4">
      <PrintTitle title={`我的帳目 · ${session.name}`} />
      <div className="no-print">
        <Link
          href={`/finance/my-entries${backQs.toString() ? `?${backQs.toString()}` : ''}`}
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回我的帳目
        </Link>
      </div>
      <MyLedgerEntriesPrintLive
        data={{
          userName: session.name,
          periodLabel,
          typeLabel,
          issuedAtIso,
          incomeTotal: roundMoney(incomeTotal),
          expenseTotal: roundMoney(expenseTotal),
          rows: entries.map((e) => ({
            id: e.id,
            typeLabel: e.type === 'INCOME' ? '收入' : '支出',
            dateLabel: formatHkDate(e.date),
            amount: e.amount,
            category: e.category || '—',
            note: e.note || '',
            projectLabel: e.project
              ? `${e.project.code} ${e.project.title}`
              : '公司恆常',
          })),
        }}
      />
    </div>
  )
}
