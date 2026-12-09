import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { CATEGORY_PATH_SEP, splitCategoryPath } from '@/lib/ledger-categories'
import { formatHkd, roundMoney } from '@/lib/money'
import { formatHkDate } from '@/lib/working-days'
import type { EntityStatus, LedgerType, Prisma } from '@prisma/client'

export function newL1Key() {
  return `l1_${randomUUID().replace(/-/g, '').slice(0, 16)}`
}

export function categoryL1(category: string | null | undefined) {
  return splitCategoryPath(String(category || ''))[0] || ''
}

/** Prisma OR filter: category is L1 or starts with `L1 / `. */
export function ledgerWhereForL1Names(l1Names: string[]): Prisma.LedgerEntryWhereInput {
  const names = [...new Set(l1Names.map((n) => n.trim()).filter(Boolean))]
  if (!names.length) return { id: '__none__' }
  return {
    OR: names.flatMap((name) => [
      { category: name },
      { category: { startsWith: `${name}${CATEGORY_PATH_SEP}` } },
    ]),
  }
}

export async function listActiveEntities() {
  return prisma.entity.findMany({
    where: { status: 'ACTIVE' },
    orderBy: [{ name: 'asc' }],
    include: {
      bindings: { orderBy: { ledgerType: 'asc' } },
    },
  })
}

export async function getEntityOrThrow(id: string) {
  const row = await prisma.entity.findUnique({
    where: { id },
    include: { bindings: { orderBy: { ledgerType: 'asc' } } },
  })
  if (!row) throw new Error('實體不存在')
  return row
}

export async function listCategoryBindings() {
  return prisma.entityCategoryBinding.findMany({
    include: { entity: { select: { id: true, name: true, code: true, status: true } } },
    orderBy: [{ ledgerType: 'asc' }, { l1Name: 'asc' }],
  })
}

export type EntityLedgerRow = {
  id: string
  type: LedgerType
  dateLabel: string
  amount: number
  category: string | null
  note: string | null
  project: { id: string; code: string; title: string } | null
  isPayable: boolean
  payablePaidAtLabel: string | null
}

export async function listEntityLedgerEntries(
  entityId: string,
  opts?: { from?: Date | null; to?: Date | null; take?: number }
) {
  const entity = await getEntityOrThrow(entityId)
  const l1ByType = {
    INCOME: entity.bindings.filter((b) => b.ledgerType === 'INCOME').map((b) => b.l1Name),
    EXPENSE: entity.bindings.filter((b) => b.ledgerType === 'EXPENSE').map((b) => b.l1Name),
  }

  const typeFilters: Prisma.LedgerEntryWhereInput[] = []
  if (l1ByType.INCOME.length) {
    typeFilters.push({
      type: 'INCOME',
      AND: [ledgerWhereForL1Names(l1ByType.INCOME)],
    })
  }
  if (l1ByType.EXPENSE.length) {
    typeFilters.push({
      type: 'EXPENSE',
      AND: [ledgerWhereForL1Names(l1ByType.EXPENSE)],
    })
  }
  if (!typeFilters.length) {
    return {
      entity,
      rows: [] as EntityLedgerRow[],
      incomeTotal: 0,
      expenseTotal: 0,
      openPayableTotal: 0,
    }
  }

  const dateFilter =
    opts?.from || opts?.to
      ? {
          date: {
            ...(opts.from ? { gte: opts.from } : {}),
            ...(opts.to ? { lte: opts.to } : {}),
          },
        }
      : {}

  const entries = await prisma.ledgerEntry.findMany({
    where: {
      OR: typeFilters,
      ...dateFilter,
    },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: opts?.take ?? 200,
    include: {
      project: { select: { id: true, code: true, title: true } },
    },
  })

  let incomeTotal = 0
  let expenseTotal = 0
  let openPayableTotal = 0
  const rows: EntityLedgerRow[] = entries.map((e) => {
    if (e.type === 'INCOME') incomeTotal += e.amount
    else {
      expenseTotal += e.amount
      if (e.isPayable && !e.payablePaidAt) openPayableTotal += e.amount
    }
    return {
      id: e.id,
      type: e.type,
      dateLabel: formatHkDate(e.date),
      amount: e.amount,
      category: e.category,
      note: e.note,
      project: e.project,
      isPayable: e.isPayable,
      payablePaidAtLabel: e.payablePaidAt ? formatHkDate(e.payablePaidAt) : null,
    }
  })

  return {
    entity,
    rows,
    incomeTotal: roundMoney(incomeTotal),
    expenseTotal: roundMoney(expenseTotal),
    openPayableTotal: roundMoney(openPayableTotal),
  }
}

export async function buildEntityFinanceReport(
  entityId: string,
  period: { from: Date; to: Date; label: string }
) {
  const { entity, rows, incomeTotal, expenseTotal, openPayableTotal } =
    await listEntityLedgerEntries(entityId, {
      from: period.from,
      to: period.to,
      take: 2000,
    })

  // Re-sort ascending for print
  const chronological = [...rows].reverse()
  const byCategory = new Map<string, { income: number; expense: number }>()
  for (const e of chronological) {
    const cat = e.category || '未分類'
    const bucket = byCategory.get(cat) || { income: 0, expense: 0 }
    if (e.type === 'INCOME') bucket.income = roundMoney(bucket.income + e.amount)
    else bucket.expense = roundMoney(bucket.expense + e.amount)
    byCategory.set(cat, bucket)
  }

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })

  return {
    periodLabel: period.label,
    issuedAtIso: new Date().toISOString(),
    companyName: company?.companyName || '本公司',
    entity: {
      id: entity.id,
      name: entity.name,
      code: entity.code,
      status: entity.status as EntityStatus,
      bindings: entity.bindings.map((b) => ({
        ledgerType: b.ledgerType,
        l1Name: b.l1Name,
      })),
    },
    incomeTotal,
    expenseTotal,
    balance: roundMoney(incomeTotal - expenseTotal),
    openPayableTotal,
    categories: [...byCategory.entries()]
      .map(([category, v]) => ({
        category,
        income: v.income,
        expense: v.expense,
      }))
      .sort((a, b) => a.category.localeCompare(b.category, 'zh-Hant')),
    entries: chronological.map((e) => ({
      ...e,
      amountLabel: formatHkd(e.amount),
    })),
  }
}

export type EntityFinanceReport = Awaited<ReturnType<typeof buildEntityFinanceReport>>
