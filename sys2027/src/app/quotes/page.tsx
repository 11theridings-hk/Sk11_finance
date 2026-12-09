import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd } from '@/lib/money'

export const dynamic = 'force-dynamic'

export default async function QuotesPage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageQuotes')) redirect('/')

  let quotes: Array<{
    id: string
    number: string
    title: string
    status: string
    createdAt: Date
    customer: { name: string; companyName: string | null } | null
    lines: Array<{ amount: number }>
  }> = []
  let dbError = ''

  try {
    quotes = await prisma.quote.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        lines: { select: { amount: true } },
        customer: { select: { name: true, companyName: true } },
      },
    })
  } catch (error) {
    dbError = error instanceof Error ? error.message : 'database_unavailable'
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">報價</h1>
          <p className="mt-1 text-sm text-zinc-500">建立 → 期數 100% → PDF → 接受轉項目。</p>
        </div>
        <Link
          href="/quotes/new"
          className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          新增
        </Link>
      </div>

      {dbError ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          資料庫尚未就緒：{dbError}
        </div>
      ) : quotes.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
          暫無報價。
          <div className="mt-3">
            <Link href="/quotes/new" className="font-semibold text-zinc-900 underline">
              建立第一張
            </Link>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          {quotes.map((q) => {
            const total = q.lines.reduce((s, l) => s + l.amount, 0)
            return (
              <li key={q.id}>
                <Link href={`/quotes/${q.id}`} className="block px-4 py-3 active:bg-zinc-50">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-500">{q.number}</div>
                      <div className="mt-0.5 truncate font-medium text-zinc-900">{q.title}</div>
                      <div className="mt-0.5 text-xs text-zinc-500">
                        {q.customer
                          ? q.customer.companyName
                            ? `${q.customer.companyName} · ${q.customer.name}`
                            : q.customer.name
                          : '未指定客戶'}
                        <span className="mx-1">·</span>
                        {q.status}
                      </div>
                    </div>
                    <div className="shrink-0 text-sm font-semibold text-zinc-900">{formatHkd(total)}</div>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
