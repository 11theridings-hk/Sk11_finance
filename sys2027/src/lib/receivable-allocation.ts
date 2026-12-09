import { roundMoney } from '@/lib/money'
import { createPaymentWithLedger } from '@/lib/payment-ledger'
import type { Prisma, ReceivableStatus } from '@prisma/client'

function statusAfterPaid(amount: number, paidAmount: number): ReceivableStatus {
  if (paidAmount <= 0) return 'DUE'
  if (paidAmount + 0.009 >= amount) return 'PAID'
  return 'PARTIAL'
}

function sortReceivablesFifo<
  T extends { dueDate: Date | null; createdAt: Date },
>(rows: T[]) {
  return [...rows].sort((a, b) => {
    if (!a.dueDate && !b.dueDate) return a.createdAt.getTime() - b.createdAt.getTime()
    if (!a.dueDate) return 1
    if (!b.dueDate) return -1
    const d = a.dueDate.getTime() - b.dueDate.getTime()
    if (d !== 0) return d
    return a.createdAt.getTime() - b.createdAt.getTime()
  })
}

/**
 * Apply a collection to a project's receivables FIFO by due date
 * (null dueDate last), then createdAt. Creates Payment + Ledger rows
 * (or links Payments to existingLedgerEntryId when provided).
 */
export async function applyCollectionToReceivablesFifo(
  tx: Prisma.TransactionClient,
  opts: {
    projectId: string
    amount: number
    paidAt: Date
    method?: string | null
    note?: string | null
    recordedById?: string | null
    batchId?: string | null
    /** Ledger「應收收款」入帳：Payments 回指同一筆 Ledger，勿再鏡射新帳。 */
    existingLedgerEntryId?: string | null
  }
) {
  let remaining = roundMoney(opts.amount)
  if (!(remaining > 0)) return { applied: 0, leftover: 0 }

  const rows = await tx.receivable.findMany({
    where: { projectId: opts.projectId, status: { not: 'WAIVED' } },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
  })

  const ordered = sortReceivablesFifo(rows)
  let applied = 0
  for (const row of ordered) {
    if (remaining <= 0) break
    const open = roundMoney(Math.max(0, row.amount - row.paidAmount))
    if (open <= 0) continue
    const take = roundMoney(Math.min(open, remaining))
    const nextPaid = roundMoney(row.paidAmount + take)
    await createPaymentWithLedger(tx, {
      receivableId: row.id,
      projectId: opts.projectId,
      amount: take,
      paidAt: opts.paidAt,
      method: opts.method ?? null,
      note: opts.note ?? null,
      recordedById: opts.recordedById ?? null,
      batchId: opts.batchId ?? null,
      existingLedgerEntryId: opts.existingLedgerEntryId ?? null,
      receivableLabel: row.label,
    })
    await tx.receivable.update({
      where: { id: row.id },
      data: {
        paidAmount: nextPaid,
        status: statusAfterPaid(row.amount, nextPaid),
      },
    })
    applied = roundMoney(applied + take)
    remaining = roundMoney(remaining - take)
  }

  return { applied, leftover: remaining }
}

/**
 * Cross-project FIFO: earliest due installment among selected projects first.
 * Each Payment mirrors a Ledger INCOME so finance totals stay complete.
 */
export async function applyCollectionAcrossProjects(
  tx: Prisma.TransactionClient,
  opts: {
    projectIds: string[]
    amount: number
    paidAt: Date
    method?: string | null
    note?: string | null
    recordedById?: string | null
    batchId?: string | null
    /** Manual splits: receivableId → amount */
    manual?: Array<{ receivableId: string; amount: number }>
    /** After manual, put leftover on remaining open installments FIFO */
    applyRemainderFifo?: boolean
  }
) {
  let remaining = roundMoney(opts.amount)
  if (!(remaining > 0)) {
    return { applied: 0, leftover: 0, lines: [] as Array<{ receivableId: string; amount: number }> }
  }

  const projectIds = [...new Set(opts.projectIds.filter(Boolean))]
  if (projectIds.length === 0) throw new Error('請選擇至少一個項目')

  const lines: Array<{ receivableId: string; amount: number }> = []

  async function payOne(receivableId: string, takeIn: number) {
    const take = roundMoney(takeIn)
    if (!(take > 0)) return 0
    const row = await tx.receivable.findFirst({
      where: { id: receivableId, projectId: { in: projectIds }, status: { not: 'WAIVED' } },
    })
    if (!row) throw new Error('應收期數不存在或不在所選項目')
    const open = roundMoney(Math.max(0, row.amount - row.paidAmount))
    if (take > open + 0.009) {
      throw new Error(`期數「${row.label}」尚欠僅 $${open.toFixed(2)}`)
    }
    const nextPaid = roundMoney(row.paidAmount + take)
    await createPaymentWithLedger(tx, {
      receivableId: row.id,
      projectId: row.projectId,
      amount: take,
      paidAt: opts.paidAt,
      method: opts.method ?? null,
      note: opts.note ?? null,
      recordedById: opts.recordedById ?? null,
      batchId: opts.batchId ?? null,
      receivableLabel: row.label,
    })
    await tx.receivable.update({
      where: { id: row.id },
      data: {
        paidAmount: nextPaid,
        status: statusAfterPaid(row.amount, nextPaid),
      },
    })
    lines.push({ receivableId: row.id, amount: take })
    return take
  }

  for (const m of opts.manual || []) {
    if (remaining <= 0) break
    const take = roundMoney(Math.min(m.amount, remaining))
    const used = await payOne(m.receivableId, take)
    remaining = roundMoney(remaining - used)
  }

  if (remaining > 0.009 && (opts.applyRemainderFifo || !opts.manual?.length)) {
    const rows = await tx.receivable.findMany({
      where: { projectId: { in: projectIds }, status: { not: 'WAIVED' } },
    })
    const ordered = sortReceivablesFifo(rows)
    for (const row of ordered) {
      if (remaining <= 0) break
      const open = roundMoney(Math.max(0, row.amount - row.paidAmount))
      if (open <= 0) continue
      const take = roundMoney(Math.min(open, remaining))
      const used = await payOne(row.id, take)
      remaining = roundMoney(remaining - used)
    }
  }

  const applied = roundMoney(opts.amount - remaining)
  return { applied, leftover: remaining, lines }
}
