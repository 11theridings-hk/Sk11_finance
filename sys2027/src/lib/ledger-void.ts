import { roundMoney } from '@/lib/money'
import type { Prisma, ReceivableStatus } from '@prisma/client'

/** Prisma where-fragment: active (not soft-voided) ledger rows. */
export const LEDGER_NOT_VOIDED = { voidedAt: null } as const

/** Prisma where-fragment: active (not soft-voided) payments. */
export const PAYMENT_NOT_VOIDED = { voidedAt: null } as const

function statusAfterPaid(
  amount: number,
  paidAmount: number,
  current: ReceivableStatus
): ReceivableStatus {
  if (current === 'WAIVED') return 'WAIVED'
  if (paidAmount <= 0) return 'DUE'
  if (paidAmount + 0.009 >= amount) return 'PAID'
  return 'PARTIAL'
}

/**
 * Soft-void a LedgerEntry (keep row for audit) and reverse any linked
 * collection Payments into Receivable.paidAmount / status.
 * Voided rows must be excluded from all accounting aggregates.
 */
export async function voidLedgerEntryInTx(
  tx: Prisma.TransactionClient,
  opts: {
    ledgerEntryId: string
    voidedById: string
    voidReason?: string | null
    now?: Date
  }
) {
  const now = opts.now ?? new Date()
  const entry = await tx.ledgerEntry.findUnique({
    where: { id: opts.ledgerEntryId },
    include: {
      collectionPayments: {
        where: { voidedAt: null },
        include: { receivable: true },
      },
    },
  })
  if (!entry) throw new Error('帳目不存在')
  if (entry.voidedAt) throw new Error('此帳目已撤銷')

  const byReceivable = new Map<
    string,
    {
      reverseAmount: number
      receivable: (typeof entry.collectionPayments)[number]['receivable']
      paymentIds: string[]
    }
  >()

  for (const pay of entry.collectionPayments) {
    const cur = byReceivable.get(pay.receivableId)
    if (cur) {
      cur.reverseAmount = roundMoney(cur.reverseAmount + pay.amount)
      cur.paymentIds.push(pay.id)
    } else {
      byReceivable.set(pay.receivableId, {
        reverseAmount: roundMoney(pay.amount),
        receivable: pay.receivable,
        paymentIds: [pay.id],
      })
    }
  }

  for (const group of byReceivable.values()) {
    const nextPaid = roundMoney(Math.max(0, group.receivable.paidAmount - group.reverseAmount))
    await tx.receivable.update({
      where: { id: group.receivable.id },
      data: {
        paidAmount: nextPaid,
        status: statusAfterPaid(group.receivable.amount, nextPaid, group.receivable.status),
      },
    })
    await tx.payment.updateMany({
      where: { id: { in: group.paymentIds } },
      data: { voidedAt: now },
    })
  }

  const reason = String(opts.voidReason || '').trim() || null
  await tx.ledgerEntry.update({
    where: { id: entry.id },
    data: {
      voidedAt: now,
      voidedById: opts.voidedById,
      voidReason: reason,
    },
  })

  return {
    id: entry.id,
    type: entry.type,
    amount: entry.amount,
    category: entry.category,
    projectId: entry.projectId,
    reducesReceivable: entry.reducesReceivable,
    isPayable: entry.isPayable,
    reversedPaymentCount: entry.collectionPayments.length,
    voidReason: reason,
  }
}
