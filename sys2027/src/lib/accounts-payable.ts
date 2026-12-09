import { prisma } from '@/lib/prisma'
import { LEDGER_NOT_VOIDED } from '@/lib/ledger-void'
import { roundMoney } from '@/lib/money'
import { formatHkDate } from '@/lib/working-days'

export type OpenPayableRow = {
  id: string
  dateLabel: string
  dueDateLabel: string
  amount: number
  category: string | null
  note: string | null
  project: { id: string; code: string; title: string } | null
  createdByName: string | null
  attachmentCount: number
}

/** Open AP = expense flagged isPayable and not yet payablePaidAt. */
export async function listOpenPayables(opts?: {
  projectId?: string | null
  createdById?: string | null
}) {
  const rows = await prisma.ledgerEntry.findMany({
    where: {
      ...LEDGER_NOT_VOIDED,
      type: 'EXPENSE',
      isPayable: true,
      payablePaidAt: null,
      ...(opts?.projectId ? { projectId: opts.projectId } : {}),
      ...(opts?.createdById ? { createdById: opts.createdById } : {}),
    },
    orderBy: [{ payableDueDate: 'asc' }, { date: 'asc' }, { createdAt: 'asc' }],
    include: {
      project: { select: { id: true, code: true, title: true } },
      createdBy: { select: { name: true } },
      _count: { select: { attachments: true } },
    },
  })

  return rows.map(
    (e): OpenPayableRow => ({
      id: e.id,
      dateLabel: formatHkDate(e.date),
      dueDateLabel: formatHkDate(e.payableDueDate),
      amount: e.amount,
      category: e.category,
      note: e.note,
      project: e.project,
      createdByName: e.createdBy?.name ?? null,
      attachmentCount: e._count.attachments,
    })
  )
}

export async function sumOpenPayables(opts?: {
  projectId?: string | null
  createdById?: string | null
}) {
  const agg = await prisma.ledgerEntry.aggregate({
    where: {
      ...LEDGER_NOT_VOIDED,
      type: 'EXPENSE',
      isPayable: true,
      payablePaidAt: null,
      ...(opts?.projectId ? { projectId: opts.projectId } : {}),
      ...(opts?.createdById ? { createdById: opts.createdById } : {}),
    },
    _sum: { amount: true },
  })
  return roundMoney(agg._sum.amount || 0)
}
