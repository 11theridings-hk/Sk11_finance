import { formatHkd, roundMoney } from '@/lib/money'
import { addWorkingDays, formatHkDate, hkStartOfDay } from '@/lib/working-days'
import {
  fillPaymentNoticeTerms,
  resolvePaymentNoticeTerms,
  resolvePaymentNoticeWorkingDays,
} from '@/lib/payment-notice-defaults'

export type ReceivableForNotice = {
  id: string
  label: string
  kind: string
  status: string
  amount: number
  paidAmount: number
  dueDate: Date | null
}

export type PaymentNoticeLine = {
  id: string
  label: string
  kind: string
  status: string
  amount: number
  paidAmount: number
  remaining: number
  dueDate: Date | null
  dueDateLabel: string
  bucket: 'overdue' | 'upcoming'
}

export function remainingOf(r: { amount: number; paidAmount: number }) {
  return Math.max(0, roundMoney(r.amount - r.paidAmount))
}

export function buildPaymentNoticeLines(
  receivables: ReceivableForNotice[],
  asOf: Date = new Date()
): { overdue: PaymentNoticeLine[]; upcoming: PaymentNoticeLine[] } {
  const today = hkStartOfDay(asOf)
  const overdue: PaymentNoticeLine[] = []
  const upcoming: PaymentNoticeLine[] = []

  for (const r of receivables) {
    if (r.status === 'PAID' || r.status === 'WAIVED') continue
    const remaining = remainingOf(r)
    if (remaining <= 0) continue

    const due = r.dueDate ? hkStartOfDay(r.dueDate) : null
    const isOverdue =
      r.status === 'OVERDUE' || (due !== null && due.getTime() < today.getTime())

    const line: PaymentNoticeLine = {
      id: r.id,
      label: r.label,
      kind: r.kind,
      status: r.status,
      amount: r.amount,
      paidAmount: r.paidAmount,
      remaining,
      dueDate: r.dueDate,
      dueDateLabel: formatHkDate(r.dueDate),
      bucket: isOverdue ? 'overdue' : 'upcoming',
    }

    if (isOverdue) overdue.push(line)
    else upcoming.push(line)
  }

  const byDue = (a: PaymentNoticeLine, b: PaymentNoticeLine) => {
    const at = a.dueDate?.getTime() ?? Number.POSITIVE_INFINITY
    const bt = b.dueDate?.getTime() ?? Number.POSITIVE_INFINITY
    return at - bt
  }
  overdue.sort(byDue)
  upcoming.sort(byDue)
  return { overdue, upcoming }
}

export function sumRemaining(lines: PaymentNoticeLine[]) {
  return roundMoney(lines.reduce((s, l) => s + l.remaining, 0))
}

export function buildPaymentNoticeDocument(opts: {
  project: { id: string; code: string; title: string }
  customer: { name: string; companyName?: string | null } | null
  company: {
    companyName: string
    address?: string | null
    phone?: string | null
    email?: string | null
    bankInfo?: string | null
    logoDataUrl?: string | null
    footerText?: string | null
    defaultPaymentNoticeTerms?: string | null
    paymentNoticeWorkingDays?: number | null
  } | null
  receivables: ReceivableForNotice[]
  terms?: string | null
  workingDays?: number | null
  issuedAt?: Date
}) {
  const issuedAt = opts.issuedAt || new Date()
  const workingDays = resolvePaymentNoticeWorkingDays(
    opts.workingDays,
    opts.company?.paymentNoticeWorkingDays
  )
  const termsTemplate = resolvePaymentNoticeTerms(
    opts.terms,
    opts.company?.defaultPaymentNoticeTerms
  )
  const terms = fillPaymentNoticeTerms(termsTemplate, workingDays)
  const payBy = addWorkingDays(issuedAt, workingDays)
  const { overdue, upcoming } = buildPaymentNoticeLines(opts.receivables, issuedAt)

  return {
    issuedAt,
    issuedAtLabel: formatHkDate(issuedAt),
    workingDays,
    payBy,
    payByLabel: formatHkDate(payBy),
    terms,
    project: opts.project,
    customer: opts.customer,
    company: opts.company,
    overdue,
    upcoming,
    overdueTotal: sumRemaining(overdue),
    upcomingTotal: sumRemaining(upcoming),
    grandRemaining: sumRemaining([...overdue, ...upcoming]),
    formatHkd,
  }
}

export type PaymentNoticeDocument = ReturnType<typeof buildPaymentNoticeDocument>
