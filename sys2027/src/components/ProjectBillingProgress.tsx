import Link from 'next/link'
import { formatHkd, roundMoney } from '@/lib/money'

export type BillingQuoteLine = {
  id: string
  description: string
  quantity: number
  unitPrice: number
  amount: number
}

export type BillingChangeOrder = {
  id: string
  number: string
  title: string
  type: string
  amountDelta: number
  status: string
}

/** Overview: original accepted quote lines + confirmed change orders (not the CO workflow tab). */
export default function ProjectBillingProgress({
  quoteId,
  quoteNumber,
  quoteLines,
  quoteTotal,
  changeOrders,
  changeDelta,
  grandTotal,
}: {
  quoteId: string
  quoteNumber: string
  quoteLines: BillingQuoteLine[]
  quoteTotal: number
  changeOrders: BillingChangeOrder[]
  changeDelta: number
  grandTotal: number
}) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">收費進程</h2>
          <p className="mt-1 text-xs text-zinc-500">
            確認報價之原收費項目 ＋ 已確認後加／減單。日常建立／確認後加單請用「後加項」分類。
          </p>
        </div>
        <Link
          href={`/quotes/${quoteId}?from=project`}
          className="text-sm font-semibold text-zinc-700 underline"
        >
          報價 {quoteNumber}
        </Link>
      </div>

      <div className="mt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          原報價項目
        </h3>
        {quoteLines.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">無明細行</p>
        ) : (
          <ul className="mt-2 divide-y divide-zinc-100 text-sm">
            {quoteLines.map((line) => (
              <li key={line.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <div className="font-medium text-zinc-900">{line.description}</div>
                  <div className="text-xs text-zinc-500">
                    {line.quantity} × {formatHkd(line.unitPrice)}
                  </div>
                </div>
                <div className="shrink-0 font-semibold text-zinc-900">{formatHkd(line.amount)}</div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-1 flex justify-between border-t border-zinc-100 pt-2 text-sm">
          <span className="text-zinc-500">報價小計</span>
          <span className="font-semibold text-zinc-900">{formatHkd(quoteTotal)}</span>
        </div>
      </div>

      <div className="mt-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          已確認後加／減單
        </h3>
        {changeOrders.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">尚無已確認變更</p>
        ) : (
          <ul className="mt-2 divide-y divide-zinc-100 text-sm">
            {changeOrders.map((co) => (
              <li key={co.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <div className="font-medium text-zinc-900">
                    {co.number} · {co.title}
                  </div>
                  <div className="text-xs text-zinc-500">{co.type}</div>
                </div>
                <div
                  className={`shrink-0 font-semibold ${
                    co.amountDelta >= 0 ? 'text-emerald-700' : 'text-amber-800'
                  }`}
                >
                  {co.amountDelta >= 0 ? '+' : ''}
                  {formatHkd(co.amountDelta)}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-1 flex justify-between border-t border-zinc-100 pt-2 text-sm">
          <span className="text-zinc-500">變更淨額</span>
          <span
            className={`font-semibold ${changeDelta >= 0 ? 'text-emerald-700' : 'text-amber-800'}`}
          >
            {changeDelta >= 0 ? '+' : ''}
            {formatHkd(changeDelta)}
          </span>
        </div>
      </div>

      <div className="mt-4 flex justify-between rounded-xl bg-zinc-50 px-3 py-3 text-sm">
        <span className="font-semibold text-zinc-700">現時合約合計</span>
        <span className="font-semibold text-zinc-900">{formatHkd(grandTotal)}</span>
      </div>
    </section>
  )
}

export function sumQuoteLines(lines: BillingQuoteLine[]) {
  return roundMoney(lines.reduce((s, l) => s + l.amount, 0))
}
