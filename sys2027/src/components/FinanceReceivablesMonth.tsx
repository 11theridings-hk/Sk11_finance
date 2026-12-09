'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { formatHkd } from '@/lib/money'
import type { FinanceProjectReceivableBudget } from '@/lib/finance-receivables'
import {
  projectCardHeadline,
  projectCardPartyLine,
  projectCardRefLine,
} from '@/lib/project-card'

export default function FinanceReceivablesMonth({
  monthValue,
  monthLabel,
  dueInMonthProjects,
  dueInMonthTotal,
  overdueProjects,
  overdueTotal,
  prevMonth,
  nextMonth,
}: {
  monthValue: string
  monthLabel: string
  dueInMonthProjects: FinanceProjectReceivableBudget[]
  dueInMonthTotal: number
  overdueProjects: FinanceProjectReceivableBudget[]
  overdueTotal: number
  prevMonth: string
  nextMonth: string
}) {
  const router = useRouter()

  return (
    <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">應收款預算（按項目）</h2>
          <p className="mt-1 text-xs text-zinc-500">
            以項目彙總應收餘款（應收合計−已收）。已收來自「登記收款」或 Ledger「應收收款」（兩者都會入 Ledger；由最早期數 FIFO
            扣減）。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/finance?tab=receivables&month=${prevMonth}`}
            className="rounded-lg bg-zinc-100 px-2.5 py-1.5 text-xs font-semibold text-zinc-800"
          >
            ← 上月
          </Link>
          <input
            type="month"
            value={monthValue}
            onChange={(e) => {
              const v = e.target.value
              if (v) router.push(`/finance?tab=receivables&month=${v}`)
            }}
            className="rounded-xl border border-zinc-200 px-3 py-1.5 text-sm"
          />
          <Link
            href={`/finance?tab=receivables&month=${nextMonth}`}
            className="rounded-lg bg-zinc-100 px-2.5 py-1.5 text-xs font-semibold text-zinc-800"
          >
            下月 →
          </Link>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-100 bg-zinc-50 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            {monthLabel} 有到期・尚欠（項目彙總）
          </div>
          <div className="mt-1 text-lg font-semibold text-zinc-900">{formatHkd(dueInMonthTotal)}</div>
          <div className="text-xs text-zinc-500">{dueInMonthProjects.length} 個項目</div>
        </div>
        <div className="rounded-xl border border-amber-100 bg-amber-50/80 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-800/80">
            截至月初已逾期・項目餘款
          </div>
          <div className="mt-1 text-lg font-semibold text-amber-950">{formatHkd(overdueTotal)}</div>
          <div className="text-xs text-amber-800/80">{overdueProjects.length} 個項目</div>
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          {monthLabel} 到期項目
        </h3>
        {dueInMonthProjects.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">此月沒有仍欠款且有到期期數的項目。</p>
        ) : (
          <ul className="mt-2 divide-y divide-zinc-100 text-sm">
            {dueInMonthProjects.map((p) => (
              <li key={p.projectId} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <Link
                    href={`/projects/${p.projectId}?tab=receivables`}
                    className="font-medium text-zinc-900 underline"
                  >
                    {projectCardHeadline(p.title, p.displayDate)}
                  </Link>
                  {projectCardPartyLine(p.companyName, p.customerName) ? (
                    <div className="mt-0.5 text-xs text-zinc-500">
                      {projectCardPartyLine(p.companyName, p.customerName)}
                    </div>
                  ) : null}
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {projectCardRefLine(p.code, p.ownerName)}
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-400">
                    本月到期尚欠 {formatHkd(p.dueInMonthRemaining)}
                    {' · '}項目應收 {formatHkd(p.billed)}／已收 {formatHkd(p.collected)}
                    {p.earliestOpenDueLabel !== '—'
                      ? ` · 最早未清 ${p.earliestOpenDueLabel}`
                      : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-zinc-400">項目餘款</div>
                  <Link
                    href={`/projects/${p.projectId}?tab=receivables`}
                    className="font-semibold text-zinc-900"
                  >
                    {formatHkd(p.remaining)}
                  </Link>
                  <div className="mt-0.5 flex flex-col items-end gap-0.5">
                    <Link
                      href={`/projects/${p.projectId}?tab=receivables`}
                      className="text-[10px] font-semibold text-zinc-800 underline"
                    >
                      登記收款
                    </Link>
                    <Link
                      href={`/projects/${p.projectId}/payment-notice/print`}
                      className="text-[10px] font-semibold text-zinc-700 underline"
                    >
                      付款通知
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {overdueProjects.length > 0 ? (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-800">
            月初前已逾期（項目仍有餘款）
          </h3>
          <ul className="mt-2 divide-y divide-amber-50 text-sm">
            {overdueProjects.slice(0, 40).map((p) => (
              <li key={p.projectId} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <Link
                    href={`/projects/${p.projectId}?tab=receivables`}
                    className="font-medium text-zinc-900 underline"
                  >
                    {projectCardHeadline(p.title, p.displayDate)}
                  </Link>
                  {projectCardPartyLine(p.companyName, p.customerName) ? (
                    <div className="mt-0.5 text-xs text-zinc-500">
                      {projectCardPartyLine(p.companyName, p.customerName)}
                    </div>
                  ) : null}
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {projectCardRefLine(p.code, p.ownerName)}
                  </div>
                  <div className="text-xs text-zinc-400">
                    已收 {formatHkd(p.collected)}／應收 {formatHkd(p.billed)}
                    {p.earliestOpenDueLabel !== '—'
                      ? ` · 最早未清 ${p.earliestOpenDueLabel}`
                      : ''}
                  </div>
                </div>
                <div className="text-right">
                  <Link
                    href={`/projects/${p.projectId}?tab=receivables`}
                    className="font-semibold text-amber-950"
                  >
                    {formatHkd(p.remaining)}
                  </Link>
                  <div>
                    <Link
                      href={`/projects/${p.projectId}?tab=receivables`}
                      className="text-[10px] font-semibold text-zinc-700 underline"
                    >
                      登記收款
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {overdueProjects.length > 40 ? (
            <p className="mt-1 text-xs text-zinc-400">只顯示前 40 個項目…</p>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
