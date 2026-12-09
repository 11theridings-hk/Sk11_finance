import { prisma } from '@/lib/prisma'
import { roundMoney } from '@/lib/money'
import { formatHkDate } from '@/lib/working-days'

export type CompanyFinancePeriod = {
  from: Date
  to: Date
  label: string
}

export function parseCompanyFinancePeriod(opts: {
  mode?: string
  year?: string
  month?: string
  from?: string
  to?: string
}): CompanyFinancePeriod {
  const mode = String(opts.mode || 'month').trim()

  const parseDay = (raw: string | undefined, end: boolean) => {
    const s = String(raw || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
    return new Date(`${s}T${end ? '23:59:59.999' : '00:00:00'}+08:00`)
  }

  if (mode === 'range') {
    const from = parseDay(opts.from, false)
    const to = parseDay(opts.to, true)
    if (!from || !to) throw new Error('請填寫有效的起迄日期')
    if (to < from) throw new Error('結束日期不可早於開始日期')
    return {
      from,
      to,
      label: `${opts.from} ～ ${opts.to}`,
    }
  }

  if (mode === 'year') {
    const year = Number(opts.year)
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      throw new Error('請選擇有效年份')
    }
    return {
      from: new Date(`${year}-01-01T00:00:00+08:00`),
      to: new Date(`${year}-12-31T23:59:59.999+08:00`),
      label: `${year} 年`,
    }
  }

  const year = Number(opts.year)
  const month = Number(opts.month)
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    month < 1 ||
    month > 12
  ) {
    throw new Error('請選擇有效年月')
  }
  const mm = String(month).padStart(2, '0')
  const lastDay = new Date(year, month, 0).getDate()
  return {
    from: new Date(`${year}-${mm}-01T00:00:00+08:00`),
    to: new Date(
      `${year}-${mm}-${String(lastDay).padStart(2, '0')}T23:59:59.999+08:00`
    ),
    label: `${year} 年 ${month} 月`,
  }
}

export async function buildCompanyFinanceReport(period: CompanyFinancePeriod) {
  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })

  const entries = await prisma.ledgerEntry.findMany({
    where: {
      voidedAt: null,
      date: { gte: period.from, lte: period.to },
    },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    include: {
      project: { select: { id: true, code: true, title: true } },
      createdBy: { select: { name: true } },
    },
  })

  let projectIncome = 0
  let projectExpense = 0
  let companyIncome = 0
  let companyExpense = 0
  let collectionIncome = 0
  let otherIncome = 0

  const byCategory = new Map<string, { income: number; expense: number }>()

  for (const e of entries) {
    const cat = e.category || '未分類'
    const bucket = byCategory.get(cat) || { income: 0, expense: 0 }
    if (e.type === 'INCOME') {
      bucket.income = roundMoney(bucket.income + e.amount)
      if (e.projectId) projectIncome += e.amount
      else companyIncome += e.amount
      if (e.reducesReceivable) collectionIncome += e.amount
      else otherIncome += e.amount
    } else {
      bucket.expense = roundMoney(bucket.expense + e.amount)
      if (e.projectId) projectExpense += e.amount
      else companyExpense += e.amount
    }
    byCategory.set(cat, bucket)
  }

  projectIncome = roundMoney(projectIncome)
  projectExpense = roundMoney(projectExpense)
  companyIncome = roundMoney(companyIncome)
  companyExpense = roundMoney(companyExpense)
  collectionIncome = roundMoney(collectionIncome)
  otherIncome = roundMoney(otherIncome)

  const incomeTotal = roundMoney(projectIncome + companyIncome)
  const expenseTotal = roundMoney(projectExpense + companyExpense)

  const receivables = await prisma.receivable.findMany({
    where: { status: { not: 'WAIVED' } },
    select: { amount: true, paidAmount: true },
  })
  let arBilled = 0
  let arCollected = 0
  for (const r of receivables) {
    arBilled += r.amount
    arCollected += r.paidAmount
  }
  arBilled = roundMoney(arBilled)
  arCollected = roundMoney(arCollected)
  const arOutstanding = roundMoney(Math.max(0, arBilled - arCollected))

  const openPayableAgg = await prisma.ledgerEntry.aggregate({
    where: { voidedAt: null, type: 'EXPENSE', isPayable: true, payablePaidAt: null },
    _sum: { amount: true },
  })
  const openPayableTotal = roundMoney(openPayableAgg._sum.amount || 0)

  return {
    periodLabel: period.label,
    issuedAtIso: new Date().toISOString(),
    companyName: company?.companyName || '本公司',
    incomeTotal,
    expenseTotal,
    balance: roundMoney(incomeTotal - expenseTotal),
    projectIncome,
    projectExpense,
    companyIncome,
    companyExpense,
    collectionIncome,
    otherIncome,
    arBilled,
    arCollected,
    arOutstanding,
    openPayableTotal,
    categories: [...byCategory.entries()]
      .map(([category, v]) => ({
        category,
        income: v.income,
        expense: v.expense,
      }))
      .sort((a, b) => a.category.localeCompare(b.category, 'zh-HK')),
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
      createdByName: e.createdBy?.name || '—',
      reducesReceivable: e.reducesReceivable,
    })),
  }
}

export type CompanyFinanceReport = Awaited<ReturnType<typeof buildCompanyFinanceReport>>
