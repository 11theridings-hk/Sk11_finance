'use client'

import Link from 'next/link'
import CollapsibleCreatePanel from '@/components/CollapsibleCreatePanel'
import LedgerEntryForm, { type LedgerProjectOption } from '@/components/LedgerEntryForm'
import {
  LedgerAttachmentPanel,
  type LedgerAttachmentView,
} from '@/components/LedgerAttachmentFields'
import LedgerVoidButton from '@/components/LedgerVoidButton'
import type { LedgerCategoryNode } from '@/lib/ledger-categories'
import { formatHkd } from '@/lib/money'

export type FinanceLedgerRow = {
  id: string
  type: 'INCOME' | 'EXPENSE'
  dateLabel: string
  amount: number
  category: string | null
  note: string | null
  project: { id: string; code: string; title: string } | null
  attachments: LedgerAttachmentView[]
  voidedAtLabel?: string | null
  voidReason?: string | null
}

export default function FinanceLedgerPanel({
  canManage,
  projects,
  incomeCategoryTree,
  expenseCategoryTree,
  entries,
  projectIncome,
  projectExpense,
  companyIncome,
  companyExpense,
  showSummaryCards = true,
  entryType = 'ALL',
  title,
  description,
  createLabel,
  aiModuleActive = true,
}: {
  canManage: boolean
  projects: LedgerProjectOption[]
  incomeCategoryTree: LedgerCategoryNode[]
  expenseCategoryTree: LedgerCategoryNode[]
  entries: FinanceLedgerRow[]
  projectIncome: number
  projectExpense: number
  companyIncome: number
  companyExpense: number
  /** 公司／項目 Ledger 結餘卡；非財務入帳者應關閉 */
  showSummaryCards?: boolean
  /** Filter list + lock create form type */
  entryType?: 'ALL' | 'INCOME' | 'EXPENSE'
  title?: string
  description?: string
  createLabel?: string
  aiModuleActive?: boolean
}) {
  const filtered =
    entryType === 'ALL' ? entries : entries.filter((e) => e.type === entryType)
  const lockedType = entryType === 'INCOME' || entryType === 'EXPENSE' ? entryType : null
  const heading =
    title ||
    (entryType === 'INCOME' ? '收入入帳' : entryType === 'EXPENSE' ? '支出入帳' : '收支入帳')
  const blurb =
    description ||
    (entryType === 'INCOME'
      ? '客戶收款請用「應收收款」或項目登記收款（會同步入帳）。其他收入亦可在此入帳。'
      : entryType === 'EXPENSE'
        ? '可勾選「應付款」列入應付清單；付清後再標已付並上傳憑證。'
        : '所有實收／實支以 Ledger 為準。項目「登記收款」或此處「應收收款」都會入帳並沖應收；勿同一筆客款重複輸入。')
  const buttonLabel =
    createLabel ||
    (entryType === 'INCOME' ? '＋ 新增收入' : entryType === 'EXPENSE' ? '＋ 新增支出' : '＋ 新增收支')

  return (
    <section className="space-y-4">
      {showSummaryCards ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              項目相關 Ledger
            </div>
            <div className="mt-2 text-sm text-zinc-600">
              收入 {formatHkd(projectIncome)} · 支出 {formatHkd(projectExpense)}
            </div>
            <div className="mt-1 text-lg font-semibold text-zinc-900">
              結餘 {formatHkd(projectIncome - projectExpense)}
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              公司恆常 Ledger
            </div>
            <div className="mt-2 text-sm text-zinc-600">
              收入 {formatHkd(companyIncome)} · 支出 {formatHkd(companyExpense)}
            </div>
            <div className="mt-1 text-lg font-semibold text-zinc-900">
              結餘 {formatHkd(companyIncome - companyExpense)}
            </div>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">{heading}</h2>
            <p className="mt-1 text-xs text-zinc-500">{blurb}</p>
          </div>
        </div>

        {canManage ? (
          <div className="mt-3">
            <CollapsibleCreatePanel buttonLabel={buttonLabel}>
              <LedgerEntryForm
                projects={projects}
                incomeCategoryTree={incomeCategoryTree}
                expenseCategoryTree={expenseCategoryTree}
                defaultType={lockedType || 'EXPENSE'}
                lockType={Boolean(lockedType)}
                aiModuleActive={aiModuleActive}
              />
            </CollapsibleCreatePanel>
          </div>
        ) : null}

        {filtered.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">尚無紀錄</p>
        ) : (
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {filtered.map((e) => {
              const voided = Boolean(e.voidedAtLabel)
              return (
              <li key={e.id} className={`py-3 ${voided ? 'opacity-60' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className={`font-medium text-zinc-900 ${voided ? 'line-through' : ''}`}>
                      {e.type === 'INCOME' ? '收入' : '支出'} · {e.category || '—'}
                      {voided ? (
                        <span className="ml-2 text-xs font-semibold text-zinc-500 no-underline">
                          已撤銷 {e.voidedAtLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-500">
                      {e.dateLabel}
                      {e.project ? (
                        <>
                          {' · '}
                          <Link href={`/projects/${e.project.id}`} className="underline">
                            {e.project.code}
                          </Link>
                        </>
                      ) : (
                        ' · 公司恆常'
                      )}
                      {e.note ? ` · ${e.note}` : ''}
                      {e.voidReason ? ` · 原因：${e.voidReason}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className={`font-semibold text-zinc-900 ${voided ? 'line-through' : ''}`}>
                      {formatHkd(e.amount)}
                    </div>
                    {canManage && !voided ? (
                      <LedgerVoidButton ledgerEntryId={e.id} compact />
                    ) : null}
                  </div>
                </div>
                {!voided ? (
                  <LedgerAttachmentPanel
                    ledgerEntryId={e.id}
                    attachments={e.attachments}
                    canManage={canManage}
                  />
                ) : e.attachments.length > 0 ? (
                  <LedgerAttachmentPanel
                    ledgerEntryId={e.id}
                    attachments={e.attachments}
                    canManage={false}
                  />
                ) : null}
              </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
