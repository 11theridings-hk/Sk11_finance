import { prisma } from '@/lib/prisma'
import { requireCapability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import { roundMoney } from '@/lib/money'
import { createPaymentWithLedger } from '@/lib/payment-ledger'
import { requireHkDateInput } from '@/lib/hk-date-input'
import type { SessionUser } from '@/lib/auth'
import type { ReceivableStatus } from '@prisma/client'

export type RecordPaymentInput = {
  projectId: string
  receivableId: string
  amount: number
  paidAt: string
  method?: string | null
  note?: string | null
}

function receivableStatusAfterPaid(amount: number, paidAmount: number): ReceivableStatus {
  if (paidAmount <= 0) return 'DUE'
  if (paidAmount + 0.009 >= amount) return 'PAID'
  return 'PARTIAL'
}

/** Shared record-payment used by web form + WhatsApp skill. */
export async function recordPaymentForActor(actor: SessionUser, input: RecordPaymentInput) {
  requireCapability(actor, 'manageFinance')

  const existing = await prisma.receivable.findFirst({
    where: { id: input.receivableId, projectId: input.projectId },
  })
  if (!existing) throw new Error('應收不存在')
  if (existing.status === 'WAIVED') throw new Error('已豁免的應收不可入帳')

  const amount = roundMoney(Number(input.amount))
  if (!(amount > 0)) throw new Error('收款金額須大於 0')

  const remaining = roundMoney(Math.max(0, existing.amount - existing.paidAmount))
  if (amount > remaining + 0.009) {
    throw new Error(`收款不可超過尚欠 ${remaining.toFixed(2)}`)
  }

  const paidAt = requireHkDateInput(input.paidAt)
  const method = String(input.method || '').trim() || null
  const note = String(input.note || '').trim() || null

  const nextPaid = roundMoney(existing.paidAmount + amount)
  const nextStatus = receivableStatusAfterPaid(existing.amount, nextPaid)

  const payment = await prisma.$transaction(async (tx) => {
    const { payment: created } = await createPaymentWithLedger(tx, {
      receivableId: input.receivableId,
      projectId: input.projectId,
      amount,
      paidAt,
      method,
      note,
      recordedById: actor.userId,
      receivableLabel: existing.label,
    })
    await tx.receivable.update({
      where: { id: input.receivableId },
      data: { paidAmount: nextPaid, status: nextStatus },
    })
    return created
  })

  await writeAudit({
    entityType: 'Payment',
    entityId: payment.id,
    projectId: input.projectId,
    action: 'CREATE',
    summary: `登記收款：${existing.label} +$${amount.toFixed(2)}（累計已付 $${nextPaid.toFixed(2)}／已入 Ledger）`,
    actorId: actor.userId,
    payload: {
      receivableId: input.receivableId,
      amount,
      paidAt: paidAt.toISOString(),
      method,
      note,
      ledgerEntryId: payment.ledgerEntryId,
      via: 'shared',
    },
  })

  return { payment, receivable: existing, nextPaid, nextStatus, amount }
}
