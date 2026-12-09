import { prisma } from '@/lib/prisma'
import { roundMoney } from '@/lib/money'
import { hkDayStart, hkMonthRange, hkParts } from '@/lib/schedule-hub'
import { formatHkDate } from '@/lib/working-days'
import {
  earliestSetupStartsAt,
  resolveProjectCardDate,
} from '@/lib/project-card'

export { hkMonthRange, hkParts }

export function monthParamFromDate(d = new Date()) {
  const p = hkParts(d)
  return `${p.year}-${String(p.month).padStart(2, '0')}`
}

export function parseMonthParam(raw: string | null | undefined) {
  const m = String(raw || '').trim().match(/^(\d{4})-(\d{2})$/)
  if (!m) {
    const p = hkParts(new Date())
    return { year: p.year, month: p.month }
  }
  return { year: Number(m[1]), month: Number(m[2]) }
}

export function shiftMonth(year: number, month: number, delta: number) {
  const idx = year * 12 + (month - 1) + delta
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 }
}

export type FinanceReceivableRow = {
  id: string
  label: string
  status: string
  amount: number
  paidAmount: number
  remaining: number
  dueDate: Date | null
  dueDateLabel: string
  project: { id: string; code: string; title: string }
}

/** Project-level AR remaining after installment paidAmount (FIFO collections). */
export type FinanceProjectReceivableBudget = {
  projectId: string
  code: string
  title: string
  /** startDate or createdAt for card headline */
  displayDate: Date | string | null
  companyName: string | null
  customerName: string | null
  ownerName: string | null
  billed: number
  collected: number
  remaining: number
  /** Sum of installment amounts due in the selected month (for context). */
  dueInMonthBilled: number
  /** Remaining on installments that are due in the selected month. */
  dueInMonthRemaining: number
  openInstallmentCount: number
  earliestOpenDueLabel: string
}

/** Open receivables with dueDate falling in [from, to). */
export async function listReceivablesDueInRange(from: Date, to: Date): Promise<FinanceReceivableRow[]> {
  const rows = await prisma.receivable.findMany({
    where: {
      status: { notIn: ['PAID', 'WAIVED'] },
      dueDate: { gte: from, lt: to },
    },
    include: {
      project: { select: { id: true, code: true, title: true } },
    },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
  })

  return rows
    .map((r) => {
      const remaining = Math.max(0, roundMoney(r.amount - r.paidAmount))
      return {
        id: r.id,
        label: r.label,
        status: r.status,
        amount: r.amount,
        paidAmount: r.paidAmount,
        remaining,
        dueDate: r.dueDate,
        dueDateLabel: formatHkDate(r.dueDate),
        project: r.project,
      }
    })
    .filter((r) => r.remaining > 0)
}

/** Overdue as of start of a month (due before month start, still unpaid). */
export async function listOverdueReceivablesBefore(before: Date): Promise<FinanceReceivableRow[]> {
  const rows = await prisma.receivable.findMany({
    where: {
      status: { notIn: ['PAID', 'WAIVED'] },
      dueDate: { not: null, lt: before },
    },
    include: {
      project: { select: { id: true, code: true, title: true } },
    },
    orderBy: [{ dueDate: 'asc' }],
  })

  return rows
    .map((r) => {
      const remaining = Math.max(0, roundMoney(r.amount - r.paidAmount))
      return {
        id: r.id,
        label: r.label,
        status: r.status,
        amount: r.amount,
        paidAmount: r.paidAmount,
        remaining,
        dueDate: r.dueDate,
        dueDateLabel: formatHkDate(r.dueDate),
        project: r.project,
      }
    })
    .filter((r) => r.remaining > 0 && r.dueDate && r.dueDate < before)
}

export function sumRemaining(rows: FinanceReceivableRow[]) {
  return roundMoney(rows.reduce((s, r) => s + r.remaining, 0))
}

/**
 * Aggregate AR by project for finance budget.
 * Remaining uses installment paidAmount (updated by FIFO when recording 應收收款).
 */
export async function listProjectReceivableBudgets(opts: {
  monthFrom: Date
  monthTo: Date
}): Promise<{
  dueInMonthProjects: FinanceProjectReceivableBudget[]
  overdueProjects: FinanceProjectReceivableBudget[]
  dueInMonthTotal: number
  overdueTotal: number
}> {
  const receivables = await prisma.receivable.findMany({
    where: { status: { not: 'WAIVED' } },
    include: {
      project: {
        select: {
          id: true,
          code: true,
          title: true,
          startDate: true,
          createdAt: true,
          customer: { select: { name: true, companyName: true } },
          owner: { select: { name: true } },
          scheduleItems: {
            where: { kind: 'SET' },
            select: { kind: true, startsAt: true },
            orderBy: { startsAt: 'asc' },
            take: 1,
          },
        },
      },
    },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
  })

  type Acc = {
    project: (typeof receivables)[number]['project']
    billed: number
    collected: number
    dueInMonthBilled: number
    dueInMonthRemaining: number
    openInstallmentCount: number
    earliestOpenDue: Date | null
    hasDueInMonth: boolean
    hasOverdue: boolean
  }

  const byProject = new Map<string, Acc>()

  for (const r of receivables) {
    let acc = byProject.get(r.projectId)
    if (!acc) {
      acc = {
        project: r.project,
        billed: 0,
        collected: 0,
        dueInMonthBilled: 0,
        dueInMonthRemaining: 0,
        openInstallmentCount: 0,
        earliestOpenDue: null,
        hasDueInMonth: false,
        hasOverdue: false,
      }
      byProject.set(r.projectId, acc)
    }
    acc.billed = roundMoney(acc.billed + r.amount)
    acc.collected = roundMoney(acc.collected + r.paidAmount)
    const rem = Math.max(0, roundMoney(r.amount - r.paidAmount))
    if (rem > 0) {
      acc.openInstallmentCount += 1
      if (r.dueDate && (!acc.earliestOpenDue || r.dueDate < acc.earliestOpenDue)) {
        acc.earliestOpenDue = r.dueDate
      }
      if (r.dueDate && r.dueDate >= opts.monthFrom && r.dueDate < opts.monthTo) {
        acc.hasDueInMonth = true
        acc.dueInMonthBilled = roundMoney(acc.dueInMonthBilled + r.amount)
        acc.dueInMonthRemaining = roundMoney(acc.dueInMonthRemaining + rem)
      }
      if (r.dueDate && r.dueDate < opts.monthFrom) {
        acc.hasOverdue = true
      }
    }
  }

  function toRow(acc: Acc): FinanceProjectReceivableBudget {
    return {
      projectId: acc.project.id,
      code: acc.project.code,
      title: acc.project.title,
      displayDate: resolveProjectCardDate({
        setupStartsAt: earliestSetupStartsAt(acc.project.scheduleItems),
        startDate: acc.project.startDate,
        createdAt: acc.project.createdAt,
      }),
      companyName: acc.project.customer?.companyName ?? null,
      customerName: acc.project.customer?.name ?? null,
      ownerName: acc.project.owner?.name ?? null,
      billed: acc.billed,
      collected: acc.collected,
      remaining: Math.max(0, roundMoney(acc.billed - acc.collected)),
      dueInMonthBilled: acc.dueInMonthBilled,
      dueInMonthRemaining: acc.dueInMonthRemaining,
      openInstallmentCount: acc.openInstallmentCount,
      earliestOpenDueLabel: formatHkDate(acc.earliestOpenDue),
    }
  }

  const dueInMonthProjects = [...byProject.values()]
    .filter((a) => a.hasDueInMonth && a.dueInMonthRemaining > 0)
    .map(toRow)
    .sort((a, b) => a.code.localeCompare(b.code))

  const overdueProjects = [...byProject.values()]
    .filter((a) => a.hasOverdue && roundMoney(a.billed - a.collected) > 0)
    .map(toRow)
    .sort((a, b) => a.code.localeCompare(b.code))

  return {
    dueInMonthProjects,
    overdueProjects,
    dueInMonthTotal: roundMoney(
      dueInMonthProjects.reduce((s, p) => s + p.dueInMonthRemaining, 0)
    ),
    overdueTotal: roundMoney(overdueProjects.reduce((s, p) => s + p.remaining, 0)),
  }
}

export function monthLabel(year: number, month: number) {
  return `${year}年${month}月`
}

export function monthInputValue(year: number, month: number) {
  return `${year}-${String(month).padStart(2, '0')}`
}

/** Export hkDayStart for callers that need day bounds. */
export { hkDayStart }
