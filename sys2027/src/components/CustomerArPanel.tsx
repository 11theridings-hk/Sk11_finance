import Link from 'next/link'
import { formatHkd } from '@/lib/money'
import type { CustomerArStatement } from '@/lib/customer-ar'
import { companyNameKey } from '@/lib/customer-ar'
import {
  projectCardHeadline,
  projectCardPartyLine,
  projectCardRefLine,
} from '@/lib/project-card'

export default function CustomerArPanel({
  data,
  statementHref,
  paymentNoticeHref,
  reconciliationHref,
  collectHref,
  showContacts = false,
}: {
  data: CustomerArStatement
  statementHref: string
  paymentNoticeHref?: string
  reconciliationHref?: string
  collectHref?: string
  showContacts?: boolean
}) {
  return (
    <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">應收帳目</h2>
          <p className="mt-0.5 text-xs text-zinc-500">{data.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {collectHref ? (
            <Link
              href={collectHref}
              className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              整筆收款分拆
            </Link>
          ) : null}
          {paymentNoticeHref ? (
            <Link
              href={paymentNoticeHref}
              className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-800"
            >
              付款通知 PDF
            </Link>
          ) : null}
          {reconciliationHref ? (
            <Link
              href={reconciliationHref}
              className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-800"
            >
              歷史對帳 PDF
            </Link>
          ) : null}
          <Link
            href={statementHref}
            className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-800"
          >
            對帳單 PDF
          </Link>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-100 bg-zinc-50 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">應收</div>
          <div className="mt-1 text-lg font-semibold text-zinc-900">{formatHkd(data.billed)}</div>
        </div>
        <div className="rounded-xl border border-zinc-100 bg-zinc-50 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">已收</div>
          <div className="mt-1 text-lg font-semibold text-zinc-900">{formatHkd(data.collected)}</div>
        </div>
        <div className="rounded-xl border border-amber-100 bg-amber-50/80 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-800/80">
            尚欠
          </div>
          <div className="mt-1 text-lg font-semibold text-amber-950">{formatHkd(data.remaining)}</div>
        </div>
      </div>

      {showContacts && data.contacts.length > 0 ? (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">聯絡人</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {data.contacts.map((c) => (
              <li key={c.id}>
                <Link href={`/finance/accounts/contact/${c.id}`} className="font-medium underline">
                  {c.name}
                </Link>
                {c.phone || c.email ? (
                  <span className="text-xs text-zinc-500">
                    {' '}
                    · {[c.phone, c.email].filter(Boolean).join(' · ')}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {data.companyName && data.scope === 'contact' ? (
        <p className="text-xs text-zinc-500">
          同公司名稱彙總：{' '}
          <Link
            href={`/finance/accounts/company/${companyNameKey(data.companyName)}`}
            className="font-semibold underline"
          >
            {data.companyName}
          </Link>
        </p>
      ) : null}

      {data.projects.length === 0 ? (
        <p className="text-sm text-zinc-500">尚無掛此聯絡人／公司名稱的項目應收。</p>
      ) : (
        <ul className="divide-y divide-zinc-100 text-sm">
          {data.projects.map((p) => (
            <li key={p.projectId} className="py-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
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
                    應收 {formatHkd(p.billed)} · 已收 {formatHkd(p.collected)}
                  </div>
                </div>
                <div className="text-right font-semibold text-zinc-900">
                  {formatHkd(p.remaining)}
                  <div className="text-[10px] font-normal text-zinc-400">尚欠</div>
                </div>
              </div>
              {p.installments.some((i) => i.remaining > 0) ? (
                <ul className="mt-2 space-y-1 border-l border-zinc-100 pl-3 text-xs text-zinc-600">
                  {p.installments
                    .filter((i) => i.remaining > 0)
                    .map((i) => (
                      <li key={i.id} className="flex justify-between gap-2">
                        <span>
                          {i.label}
                          {i.dueDateLabel !== '—' ? ` · ${i.dueDateLabel}` : ''}
                        </span>
                        <span>{formatHkd(i.remaining)}</span>
                      </li>
                    ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
