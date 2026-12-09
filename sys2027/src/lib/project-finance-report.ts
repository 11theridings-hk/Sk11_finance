import { formatHkd, roundMoney } from '@/lib/money'
import { formatHkDate } from '@/lib/working-days'
import { PROJECT_STATUS_LABELS } from '@/lib/project-status'
import type { ProjectStatus } from '@prisma/client'

export type FinanceReportQuoteLine = {
  id: string
  description: string
  quantity: number
  unitPrice: number
  amount: number
}

export type FinanceReportChangeOrder = {
  id: string
  number: string
  title: string
  type: string
  status: string
  amountDelta: number
}

export type FinanceReportReceivable = {
  id: string
  label: string
  status: string
  amount: number
  paidAmount: number
  remaining: number
  dueDateLabel: string
}

export type FinanceReportPayment = {
  id: string
  receivableLabel: string
  amount: number
  paidAtLabel: string
  method: string | null
  note: string | null
}

export type FinanceReportLedger = {
  id: string
  type: 'INCOME' | 'EXPENSE'
  dateLabel: string
  amount: number
  category: string | null
  note: string | null
  reducesReceivable?: boolean
  isPayable?: boolean
  payableOpen?: boolean
}

export function buildProjectFinanceReport(opts: {
  project: { id: string; code: string; title: string; status: ProjectStatus }
  customer: { name: string; companyName?: string | null } | null
  company: {
    companyName: string
    address?: string | null
    phone?: string | null
    email?: string | null
    logoDataUrl?: string | null
    footerText?: string | null
  } | null
  quoteNumber: string | null
  quoteLines: FinanceReportQuoteLine[]
  changeOrders: FinanceReportChangeOrder[]
  receivables: Array<{
    id: string
    label: string
    status: string
    amount: number
    paidAmount: number
    dueDate: Date | null
    payments: Array<{
      id: string
      amount: number
      paidAt: Date
      method: string | null
      note: string | null
    }>
  }>
  ledgerEntries: Array<{
    id: string
    type: 'INCOME' | 'EXPENSE'
    date: Date
    amount: number
    category: string | null
    note: string | null
    /** When true, this income already landed in receivable paidAmount via FIFO. */
    reducesReceivable?: boolean
    isPayable?: boolean
    payablePaidAt?: Date | null
  }>
  issuedAt?: Date
}) {
  const issuedAt = opts.issuedAt || new Date()
  const quoteTotal = roundMoney(opts.quoteLines.reduce((s, l) => s + l.amount, 0))
  const confirmedCos = opts.changeOrders.filter((c) => c.status === 'CONFIRMED')
  const changeDelta = roundMoney(confirmedCos.reduce((s, c) => s + c.amountDelta, 0))
  const contractTotal = roundMoney(quoteTotal + changeDelta)

  const receivables = opts.receivables.map((r) => {
    const remaining = Math.max(0, roundMoney(r.amount - r.paidAmount))
    return {
      id: r.id,
      label: r.label,
      status: r.status,
      amount: r.amount,
      paidAmount: r.paidAmount,
      remaining,
      dueDateLabel: formatHkDate(r.dueDate),
    } satisfies FinanceReportReceivable
  })
  const receivableBilled = roundMoney(receivables.reduce((s, r) => s + r.amount, 0))
  const receivableCollected = roundMoney(receivables.reduce((s, r) => s + r.paidAmount, 0))
  const receivableOutstanding = roundMoney(receivables.reduce((s, r) => s + r.remaining, 0))

  const payments: FinanceReportPayment[] = []
  for (const r of opts.receivables) {
    for (const p of r.payments) {
      payments.push({
        id: p.id,
        receivableLabel: r.label,
        amount: p.amount,
        paidAtLabel: formatHkDate(p.paidAt),
        method: p.method,
        note: p.note,
      })
    }
  }
  payments.sort((a, b) => a.paidAtLabel.localeCompare(b.paidAtLabel))

  const ledger = opts.ledgerEntries.map((e) => ({
    id: e.id,
    type: e.type,
    dateLabel: formatHkDate(e.date),
    amount: e.amount,
    category: e.category,
    note: e.note,
    reducesReceivable: Boolean(e.reducesReceivable),
    isPayable: Boolean(e.isPayable),
    payableOpen: Boolean(e.isPayable && !e.payablePaidAt),
  }))
  /** Other income only — AR collections live on receivable paidAmount (FIFO / 登記收款). */
  const ledgerOtherIncome = roundMoney(
    ledger
      .filter((e) => e.type === 'INCOME' && !e.reducesReceivable)
      .reduce((s, e) => s + e.amount, 0)
  )
  const ledgerIncome = roundMoney(
    ledger.filter((e) => e.type === 'INCOME').reduce((s, e) => s + e.amount, 0)
  )
  const ledgerExpense = roundMoney(
    ledger.filter((e) => e.type === 'EXPENSE').reduce((s, e) => s + e.amount, 0)
  )
  const openPayableTotal = roundMoney(
    ledger.filter((e) => e.payableOpen).reduce((s, e) => s + e.amount, 0)
  )

  const revenueRecognized = roundMoney(receivableCollected + ledgerOtherIncome)
  const grossEstimate = roundMoney(contractTotal - ledgerExpense)
  const cashProfit = roundMoney(revenueRecognized - ledgerExpense)

  // Keep payload JSON-serializable for Client Components (no Date / functions).
  return {
    issuedAtLabel: formatHkDate(issuedAt),
    project: {
      ...opts.project,
      statusLabel: PROJECT_STATUS_LABELS[opts.project.status],
    },
    customer: opts.customer,
    company: opts.company,
    quoteNumber: opts.quoteNumber,
    quoteLines: opts.quoteLines,
    quoteTotal,
    confirmedChangeOrders: confirmedCos,
    changeDelta,
    contractTotal,
    receivables,
    receivableBilled,
    receivableCollected,
    receivableOutstanding,
    payments,
    ledger,
    ledgerIncome,
    ledgerOtherIncome,
    ledgerExpense,
    openPayableTotal,
    revenueRecognized,
    grossEstimate,
    cashProfit,
  }
}

export type ProjectFinanceReport = ReturnType<typeof buildProjectFinanceReport>
