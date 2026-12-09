import { formatHkd, roundMoney } from '@/lib/money'
import { addWorkingDays, formatHkDate, hkStartOfDay } from '@/lib/working-days'
import {
  fillPaymentNoticeTerms,
  resolvePaymentNoticeTerms,
  resolvePaymentNoticeWorkingDays,
} from '@/lib/payment-notice-defaults'
import type { CustomerArContactRef } from '@/lib/customer-ar'

export type CustomerNoticeReceivable = {
  id: string
  label: string
  kind: string
  status: string
  amount: number
  paidAmount: number
  dueDate: Date | null
  projectCode: string
  projectTitle: string
}

export type CustomerPaymentNoticeLine = {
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
  projectCode: string
  projectTitle: string
  /** Display: project · instalment */
  lineLabel: string
}

function remainingOf(r: { amount: number; paidAmount: number }) {
  return Math.max(0, roundMoney(r.amount - r.paidAmount))
}

export function buildCustomerPaymentNoticeLines(
  receivables: CustomerNoticeReceivable[],
  asOf: Date = new Date()
): { overdue: CustomerPaymentNoticeLine[]; upcoming: CustomerPaymentNoticeLine[] } {
  const today = hkStartOfDay(asOf)
  const overdue: CustomerPaymentNoticeLine[] = []
  const upcoming: CustomerPaymentNoticeLine[] = []

  for (const r of receivables) {
    if (r.status === 'PAID' || r.status === 'WAIVED') continue
    const remaining = remainingOf(r)
    if (remaining <= 0) continue

    const due = r.dueDate ? hkStartOfDay(r.dueDate) : null
    const isOverdue =
      r.status === 'OVERDUE' || (due !== null && due.getTime() < today.getTime())

    const line: CustomerPaymentNoticeLine = {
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
      projectCode: r.projectCode,
      projectTitle: r.projectTitle,
      lineLabel: `${r.projectCode} · ${r.label}`,
    }

    if (isOverdue) overdue.push(line)
    else upcoming.push(line)
  }

  const byDue = (a: CustomerPaymentNoticeLine, b: CustomerPaymentNoticeLine) => {
    const at = a.dueDate?.getTime() ?? Number.POSITIVE_INFINITY
    const bt = b.dueDate?.getTime() ?? Number.POSITIVE_INFINITY
    if (at !== bt) return at - bt
    return a.lineLabel.localeCompare(b.lineLabel)
  }
  overdue.sort(byDue)
  upcoming.sort(byDue)
  return { overdue, upcoming }
}

function sumRemaining(lines: CustomerPaymentNoticeLine[]) {
  return roundMoney(lines.reduce((s, l) => s + l.remaining, 0))
}

export function buildCustomerPaymentNoticeDocument(opts: {
  scope: 'contact' | 'company'
  title: string
  subtitle: string
  contacts: CustomerArContactRef[]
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
  receivables: CustomerNoticeReceivable[]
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
  const { overdue, upcoming } = buildCustomerPaymentNoticeLines(opts.receivables, issuedAt)

  return {
    scope: opts.scope,
    title: opts.title,
    subtitle: opts.subtitle,
    contacts: opts.contacts,
    issuedAt,
    issuedAtLabel: formatHkDate(issuedAt),
    workingDays,
    payBy,
    payByLabel: formatHkDate(payBy),
    terms,
    company: opts.company,
    overdue,
    upcoming,
    overdueTotal: sumRemaining(overdue),
    upcomingTotal: sumRemaining(upcoming),
    grandRemaining: sumRemaining([...overdue, ...upcoming]),
    formatHkd,
  }
}

export type CustomerPaymentNoticeDocument = ReturnType<
  typeof buildCustomerPaymentNoticeDocument
>
