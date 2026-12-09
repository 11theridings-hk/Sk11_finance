import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can, canCreateLedger } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd, roundMoney } from '@/lib/money'
import { LEDGER_NOT_VOIDED } from '@/lib/ledger-void'
import { formatHkDate } from '@/lib/working-days'
import {
  resolveInitialCategoryLists,
  resolveLedgerCategoryTree,
} from '@/lib/ledger-categories'
import FinanceReceivablesMonth from '@/components/FinanceReceivablesMonth'
import FinanceLedgerPanel from '@/components/FinanceLedgerPanel'
import FinancePayablesPanel from '@/components/FinancePayablesPanel'
import FinanceTabNav from '@/components/FinanceTabNav'
import FinanceCategorySettingsForm from '@/components/FinanceCategorySettingsForm'
import {
  listOpenPayables,
  sumOpenPayables,
  type OpenPayableRow,
} from '@/lib/accounts-payable'
import {
  parseFinanceTab,
  type FinanceTab,
} from '@/lib/finance-tabs'
import {
  hkMonthRange,
  listProjectReceivableBudgets,
  monthInputValue,
  monthLabel,
  parseMonthParam,
  shiftMonth,
  type FinanceProjectReceivableBudget,
} from '@/lib/finance-receivables'
import { isModuleActive } from '@/lib/modules'

export const dynamic = 'force-dynamic'

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; tab?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  const canViewFinance = can(session, 'viewFinance')
  const canManageFinance = can(session, 'manageFinance')
  const canLedger = canCreateLedger(session)
  if (!canViewFinance && !canLedger) redirect('/')

  const aiModuleActive = await isModuleActive('ai')

  const sp = await searchParams
  const { year, month } = parseMonthParam(sp.month)
  const { from, to } = hkMonthRange(year, month)
  const prev = shiftMonth(year, month, -1)
  const next = shiftMonth(year, month, 1)
  const monthValue = monthInputValue(year, month)
  const canManage = canLedger

  const allowedTabs: FinanceTab[] = ['overview']
  if (canLedger || canViewFinance) {
    allowedTabs.push('income', 'expense')
  }
  if (canViewFinance) allowedTabs.push('receivables')
  if (canLedger || canViewFinance) allowedTabs.push('payables')
  if (canLedger) allowedTabs.push('my-entries')
  if (canViewFinance || canLedger) allowedTabs.push('reports')
  if (canManageFinance) allowedTabs.push('categories')

  const activeTab = parseFinanceTab(sp.tab, allowedTabs)

  let income = 0
  let expense = 0
  let projectIncome = 0
  let projectExpense = 0
  let companyIncome = 0
  let companyExpense = 0
  let arBilled = 0
  let arCollected = 0
  let openPayableTotal = 0
  let openPayables: OpenPayableRow[] = []
  let dbError = ''
  let dueInMonthProjects: FinanceProjectReceivableBudget[] = []
  let overdueProjects: FinanceProjectReceivableBudget[] = []
  let dueInMonthTotal = 0
  let overdueTotal = 0
  let ledgerRows: {
    id: string
    type: 'INCOME' | 'EXPENSE'
    dateLabel: string
    amount: number
    category: string | null
    note: string | null
    project: { id: string; code: string; title: string } | null
    attachments: Array<{
      id: string
      fileUrl: string
      fileName: string | null
      sourceName: string | null
      size: number | null
    }>
  }[] = []
  let myEntryRows: typeof ledgerRows = []
  let myIncomeTotal = 0
  let myExpenseTotal = 0
  let projectOptions: { id: string; code: string; title: string }[] = []
  let incomeCategoryTree = resolveLedgerCategoryTree('INCOME', null)
  let expenseCategoryTree = resolveLedgerCategoryTree('EXPENSE', null)
  let categorySettings = resolveInitialCategoryLists(null, null)
  let entityBindOptions: { id: string; name: string; code: string | null }[] = []
  let entityL1Bindings: Array<{
    ledgerType: 'INCOME' | 'EXPENSE'
    l1Name: string
    entityId: string
  }> = []
  const canBindEntities =
    canManageFinance && can(session, 'manageEntities')

  try {
    const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
    incomeCategoryTree = resolveLedgerCategoryTree('INCOME', company)
    expenseCategoryTree = resolveLedgerCategoryTree('EXPENSE', company)
    categorySettings = resolveInitialCategoryLists(
      company?.ledgerIncomeCategories,
      company?.ledgerExpenseCategories
    )

    if (canManageFinance) {
      try {
        const { isModuleActive } = await import('@/lib/modules')
        if (await isModuleActive('entities')) {
          const [ents, binds] = await Promise.all([
            prisma.entity.findMany({
              where: { status: 'ACTIVE' },
              orderBy: { name: 'asc' },
              select: { id: true, name: true, code: true },
            }),
            prisma.entityCategoryBinding.findMany({
              select: { ledgerType: true, l1Name: true, entityId: true },
            }),
          ])
          entityBindOptions = ents
          entityL1Bindings = binds
        }
      } catch {
        // Entity tables may not exist yet before migration.
      }
    }

    if (canViewFinance) {
      const [
        incomeAgg,
        expenseAgg,
        projectIncomeAgg,
        projectExpenseAgg,
        companyIncomeAgg,
        companyExpenseAgg,
        arRows,
      ] = await Promise.all([
        prisma.ledgerEntry.aggregate({
          where: { ...LEDGER_NOT_VOIDED, type: 'INCOME' },
          _sum: { amount: true },
        }),
        prisma.ledgerEntry.aggregate({
          where: { ...LEDGER_NOT_VOIDED, type: 'EXPENSE' },
          _sum: { amount: true },
        }),
        prisma.ledgerEntry.aggregate({
          where: { ...LEDGER_NOT_VOIDED, type: 'INCOME', projectId: { not: null } },
          _sum: { amount: true },
        }),
        prisma.ledgerEntry.aggregate({
          where: { ...LEDGER_NOT_VOIDED, type: 'EXPENSE', projectId: { not: null } },
          _sum: { amount: true },
        }),
        prisma.ledgerEntry.aggregate({
          where: { ...LEDGER_NOT_VOIDED, type: 'INCOME', projectId: null },
          _sum: { amount: true },
        }),
        prisma.ledgerEntry.aggregate({
          where: { ...LEDGER_NOT_VOIDED, type: 'EXPENSE', projectId: null },
          _sum: { amount: true },
        }),
        prisma.receivable.findMany({
          where: { status: { not: 'WAIVED' } },
          select: { amount: true, paidAmount: true },
        }),
      ])

      income = roundMoney(incomeAgg._sum.amount || 0)
      expense = roundMoney(expenseAgg._sum.amount || 0)
      projectIncome = roundMoney(projectIncomeAgg._sum.amount || 0)
      projectExpense = roundMoney(projectExpenseAgg._sum.amount || 0)
      companyIncome = roundMoney(companyIncomeAgg._sum.amount || 0)
      companyExpense = roundMoney(companyExpenseAgg._sum.amount || 0)
      for (const r of arRows) {
        arBilled += r.amount
        arCollected += r.paidAmount
      }
      arBilled = roundMoney(arBilled)
      arCollected = roundMoney(arCollected)
    }

    const entries = await prisma.ledgerEntry.findMany({
      where: canViewFinance ? undefined : { createdById: session.userId },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 80,
      include: {
        project: { select: { id: true, code: true, title: true } },
        attachments: { orderBy: { createdAt: 'asc' } },
      },
    })

    if (!canViewFinance) {
      for (const e of entries) {
        if (e.voidedAt) continue
        if (e.type === 'INCOME') {
          income += e.amount
          if (e.projectId) projectIncome += e.amount
          else companyIncome += e.amount
        } else {
          expense += e.amount
          if (e.projectId) projectExpense += e.amount
          else companyExpense += e.amount
        }
      }
      income = roundMoney(income)
      expense = roundMoney(expense)
      projectIncome = roundMoney(projectIncome)
      projectExpense = roundMoney(projectExpense)
      companyIncome = roundMoney(companyIncome)
      companyExpense = roundMoney(companyExpense)
    }

    const mapEntry = (e: (typeof entries)[number]) => ({
      id: e.id,
      type: e.type,
      dateLabel: formatHkDate(e.date),
      amount: e.amount,
      category: e.category,
      note: e.note,
      project: e.project,
      voidedAtLabel: e.voidedAt ? formatHkDate(e.voidedAt) : null,
      voidReason: e.voidReason,
      attachments: e.attachments.map((a) => ({
        id: a.id,
        fileUrl: a.fileUrl,
        fileName: a.fileName,
        sourceName: a.sourceName,
        size: a.size,
      })),
    })

    ledgerRows = entries.map(mapEntry)

    if (canLedger) {
      const mine = await prisma.ledgerEntry.findMany({
        where: { createdById: session.userId },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 100,
        include: {
          project: { select: { id: true, code: true, title: true } },
          attachments: { orderBy: { createdAt: 'asc' } },
        },
      })
      myEntryRows = mine.map(mapEntry)
      for (const e of mine) {
        if (e.voidedAt) continue
        if (e.type === 'INCOME') myIncomeTotal += e.amount
        else myExpenseTotal += e.amount
      }
      myIncomeTotal = roundMoney(myIncomeTotal)
      myExpenseTotal = roundMoney(myExpenseTotal)
    }

    projectOptions = await prisma.project.findMany({
      where: { status: { in: ['ACTIVE', 'ON_HOLD'] } },
      orderBy: { updatedAt: 'desc' },
      take: 200,
      select: { id: true, code: true, title: true },
    })

    if (canViewFinance) {
      const budgets = await listProjectReceivableBudgets({ monthFrom: from, monthTo: to })
      dueInMonthProjects = budgets.dueInMonthProjects
      overdueProjects = budgets.overdueProjects
      dueInMonthTotal = budgets.dueInMonthTotal
      overdueTotal = budgets.overdueTotal
      openPayables = await listOpenPayables()
      openPayableTotal = await sumOpenPayables()
    } else if (canLedger) {
      openPayables = await listOpenPayables({ createdById: session.userId })
      openPayableTotal = await sumOpenPayables({ createdById: session.userId })
    }
  } catch (error) {
    dbError = error instanceof Error ? error.message : 'database_unavailable'
  }

  const arOutstanding = roundMoney(Math.max(0, arBilled - arCollected))
  const incomeCount = ledgerRows.filter((e) => e.type === 'INCOME').length
  const expenseCount = ledgerRows.filter((e) => e.type === 'EXPENSE').length

  const tabCounts: Partial<Record<FinanceTab, number>> = {
    income: incomeCount,
    expense: expenseCount,
    payables: openPayables.length,
    'my-entries': myEntryRows.length,
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">財務</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {canViewFinance
            ? '收入／支出雙方總結；應收、應付分欄處理；報表可按期間產生 PDF。'
            : '可入帳與查自己的帳目；公司總覽與應收僅財務員／管理員可見。'}
        </p>
      </div>

      {dbError ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          資料庫尚未就緒：{dbError}
        </div>
      ) : (
        <>
          {/* 雙方總結：收入側 / 支出側 */}
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-2xl border border-zinc-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-zinc-900">收入側</h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {canViewFinance ? '應收' : '我的收入'}
                  </div>
                  <div className="mt-1 text-sm font-semibold sm:text-lg">
                    {formatHkd(canViewFinance ? arBilled : myIncomeTotal || income)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {canViewFinance ? '已收' : 'Ledger 收入'}
                  </div>
                  <div className="mt-1 text-sm font-semibold sm:text-lg">
                    {formatHkd(canViewFinance ? arCollected : income)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {canViewFinance ? '未收' : '—'}
                  </div>
                  <div className="mt-1 text-sm font-semibold sm:text-lg">
                    {canViewFinance ? formatHkd(arOutstanding) : '—'}
                  </div>
                </div>
              </div>
              {canViewFinance ? (
                <p className="mt-2 text-xs text-zinc-500">
                  Ledger 收入 {formatHkd(income)}（含應收收款）
                </p>
              ) : null}
            </section>

            <section className="rounded-2xl border border-zinc-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-zinc-900">支出側</h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Ledger 支出
                  </div>
                  <div className="mt-1 text-sm font-semibold sm:text-lg">{formatHkd(expense)}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    應付未付
                  </div>
                  <div className="mt-1 text-sm font-semibold sm:text-lg">
                    {formatHkd(openPayableTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    結餘
                  </div>
                  <div className="mt-1 text-sm font-semibold sm:text-lg">
                    {formatHkd(income - expense)}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-xs text-zinc-500">支出含未付應付款（已計盈虧）</p>
            </section>
          </div>

          <FinanceTabNav
            active={activeTab}
            tabs={allowedTabs}
            month={monthValue}
            counts={tabCounts}
          />

          {activeTab === 'overview' ? (
            <div className="space-y-4">
              {canViewFinance ? (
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
              <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
                <h2 className="text-sm font-semibold text-zinc-900">本頁分類</h2>
                <p className="mt-2 text-xs text-zinc-500">
                  「收入／支出」入帳；「應收款」跟客帳；「應付款」跟未付支出；「我的帳目」只看自己建立的；「財務報表」產生期間 PDF；「分類設置」可設最多 4 層收支分類。
                </p>
              </section>
            </div>
          ) : null}

          {activeTab === 'income' ? (
            <FinanceLedgerPanel
              canManage={canManage}
              projects={projectOptions}
              incomeCategoryTree={incomeCategoryTree}
              expenseCategoryTree={expenseCategoryTree}
              entries={ledgerRows}
              projectIncome={projectIncome}
              projectExpense={projectExpense}
              companyIncome={companyIncome}
              companyExpense={companyExpense}
              showSummaryCards={false}
              entryType="INCOME"
              aiModuleActive={aiModuleActive}
            />
          ) : null}

          {activeTab === 'expense' ? (
            <FinanceLedgerPanel
              canManage={canManage}
              projects={projectOptions}
              incomeCategoryTree={incomeCategoryTree}
              expenseCategoryTree={expenseCategoryTree}
              entries={ledgerRows}
              projectIncome={projectIncome}
              projectExpense={projectExpense}
              companyIncome={companyIncome}
              companyExpense={companyExpense}
              showSummaryCards={false}
              entryType="EXPENSE"
              aiModuleActive={aiModuleActive}
            />
          ) : null}

          {activeTab === 'receivables' && canViewFinance ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-zinc-800">
                <Link href="/finance/accounts" className="underline">
                  客戶應收查詢（聯絡人／公司名稱）
                </Link>
              </div>
              <FinanceReceivablesMonth
                monthValue={monthValue}
                monthLabel={monthLabel(year, month)}
                dueInMonthProjects={dueInMonthProjects}
                dueInMonthTotal={dueInMonthTotal}
                overdueProjects={overdueProjects}
                overdueTotal={overdueTotal}
                prevMonth={monthInputValue(prev.year, prev.month)}
                nextMonth={monthInputValue(next.year, next.month)}
              />
              <p className="text-xs text-zinc-500">
                按項目看餘款。登記收款或 Ledger「應收收款」都會入現金帳並沖期數。
              </p>
            </div>
          ) : null}

          {activeTab === 'payables' ? (
            <FinancePayablesPanel
              items={openPayables}
              total={openPayableTotal}
              canManage={canManage}
              title={canViewFinance ? '應付款（未付）' : '我建立的應付款（未付）'}
            />
          ) : null}

          {activeTab === 'my-entries' && canLedger ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-zinc-500">只顯示你建立的最近帳目。</p>
                <Link
                  href="/finance/my-entries"
                  className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white"
                >
                  篩選／產生列表
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    我的收入
                  </div>
                  <div className="mt-1 text-lg font-semibold">{formatHkd(myIncomeTotal)}</div>
                </div>
                <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    我的支出
                  </div>
                  <div className="mt-1 text-lg font-semibold">{formatHkd(myExpenseTotal)}</div>
                </div>
                <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    筆數
                  </div>
                  <div className="mt-1 text-lg font-semibold">{myEntryRows.length}</div>
                </div>
              </div>
              <FinanceLedgerPanel
                canManage={false}
                projects={projectOptions}
                incomeCategoryTree={incomeCategoryTree}
                expenseCategoryTree={expenseCategoryTree}
                entries={myEntryRows}
                projectIncome={0}
                projectExpense={0}
                companyIncome={0}
                companyExpense={0}
                showSummaryCards={false}
                entryType="ALL"
                title="我建立的帳目"
                description="完整日期篩選與 PDF／列印請用「篩選／產生列表」。"
              />
            </div>
          ) : null}

          {activeTab === 'reports' ? (
            <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-zinc-900">財務報表入口</h2>
              <ul className="space-y-2 text-sm">
                {canViewFinance ? (
                  <>
                    <li>
                      <Link href="/finance/report" className="font-semibold underline">
                        公司財務報表（按月／年／自訂期 PDF）
                      </Link>
                    </li>
                    <li>
                      <Link href="/finance/accounts" className="font-semibold underline">
                        客戶應收查詢／對帳／付款通知
                      </Link>
                    </li>
                  </>
                ) : null}
                {canLedger ? (
                  <li>
                    <Link href="/finance/my-entries" className="font-semibold underline">
                      我的帳目列表（篩選／列印）
                    </Link>
                  </li>
                ) : null}
                <li>
                  <Link href="/projects" className="font-semibold underline">
                    項目財務報告（於各項目產生）
                  </Link>
                </li>
              </ul>
            </section>
          ) : null}

          {activeTab === 'categories' && canManageFinance ? (
            <FinanceCategorySettingsForm
              initialIncome={categorySettings.income}
              initialExpense={categorySettings.expense}
              entityOptions={entityBindOptions}
              entityBindings={entityL1Bindings}
              canBindEntity={canBindEntities}
            />
          ) : null}
        </>
      )}
    </div>
  )
}
