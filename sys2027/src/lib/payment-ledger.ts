import { roundMoney } from '@/lib/money'
import { RECEIVABLE_INCOME_CATEGORY } from '@/lib/ledger-categories'
import type { Prisma } from '@prisma/client'

/**
 * Create a Payment and its mirroring Ledger INCOME (應收收款) in one step,
 * or attach the Payment to an existing reducesReceivable LedgerEntry.
 */
export async function createPaymentWithLedger(
  tx: Prisma.TransactionClient,
  opts: {
    receivableId: string
    projectId: string
    amount: number
    paidAt: Date
    method?: string | null
    note?: string | null
    recordedById?: string | null
    batchId?: string | null
    /** When set (Ledger FIFO path), reuse this entry instead of creating another. */
    existingLedgerEntryId?: string | null
    receivableLabel?: string | null
  }
) {
  const amount = roundMoney(opts.amount)
  if (!(amount > 0)) throw new Error('收款金額須大於 0')

  let ledgerEntryId = opts.existingLedgerEntryId || null
  if (!ledgerEntryId) {
    const note =
      opts.note ||
      (opts.receivableLabel ? `應收收款／${opts.receivableLabel}` : '應收收款')
    const ledger = await tx.ledgerEntry.create({
      data: {
        type: 'INCOME',
        date: opts.paidAt,
        amount,
        category: RECEIVABLE_INCOME_CATEGORY,
        note,
        projectId: opts.projectId,
        reducesReceivable: true,
        createdById: opts.recordedById ?? null,
      },
    })
    ledgerEntryId = ledger.id
  }

  const payment = await tx.payment.create({
    data: {
      receivableId: opts.receivableId,
      amount,
      paidAt: opts.paidAt,
      method: opts.method ?? null,
      note: opts.note ?? null,
      recordedById: opts.recordedById ?? null,
      batchId: opts.batchId ?? null,
      ledgerEntryId,
    },
  })

  return { payment, ledgerEntryId }
}
