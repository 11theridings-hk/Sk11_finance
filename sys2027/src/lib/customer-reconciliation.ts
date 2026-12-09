import { prisma } from '@/lib/prisma'
import { roundMoney } from '@/lib/money'
import { formatHkDate } from '@/lib/working-days'
import {
  decodeCompanyNameKey,
  displayCompanyName,
  normalizeCompanyName,
  type CustomerArContactRef,
} from '@/lib/customer-ar'

export type ReconciliationPaymentLine = {
  id: string
  paidAt: Date
  paidAtLabel: string
  amount: number
  method: string | null
  note: string | null
  batchId: string | null
  projectCode: string
  projectTitle: string
  receivableLabel: string
}

export type ReconciliationOpenLine = {
  id: string
  projectCode: string
  projectTitle: string
  label: string
  dueDateLabel: string
  amount: number
  paidAmount: number
  remaining: number
}

export type CustomerReconciliation = {
  scope: 'contact' | 'company'
  title: string
  subtitle: string
  contacts: CustomerArContactRef[]
  companyName: string | null
  from: Date
  to: Date
  fromLabel: string
  toLabel: string
  openingOutstanding: number
  periodCollected: number
  closingOutstanding: number
  payments: ReconciliationPaymentLine[]
  openInstallments: ReconciliationOpenLine[]
}

function parseDayBound(raw: string | null | undefined, endOfDay: boolean) {
  const s = String(raw || '').trim()
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const iso = endOfDay
    ? `${m[1]}-${m[2]}-${m[3]}T23:59:59.999+08:00`
    : `${m[1]}-${m[2]}-${m[3]}T00:00:00+08:00`
  return new Date(iso)
}

/** Default: last 12 months through today (HK). */
export function resolveReconciliationRange(fromRaw?: string | null, toRaw?: string | null) {
  const to =
    parseDayBound(toRaw, true) ||
    new Date(
      new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' }) + 'T23:59:59.999+08:00'
    )
  let from = parseDayBound(fromRaw, false)
  if (!from) {
    const d = new Date(to)
    d.setUTCFullYear(d.getUTCFullYear() - 1)
    // Approximate: 12 months before `to` calendar day in HK
    const toParts = to.toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' }).split('-')
    const y = Number(toParts[0]) - 1
    const mo = toParts[1]
    const da = toParts[2]
    from = new Date(`${y}-${mo}-${da}T00:00:00+08:00`)
  }
  if (from.getTime() > to.getTime()) {
    const tmp = from
    from = new Date(to.toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' }) + 'T00:00:00+08:00')
    // swap ends: use original from as end-of-day
    const end = new Date(
      tmp.toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' }) + 'T23:59:59.999+08:00'
    )
    return { from, to: end }
  }
  return { from, to }
}

export function rangeInputValue(d: Date) {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' })
}

async function loadProjectsForCustomerIds(customerIds: string[]) {
  if (customerIds.length === 0) return []
  return prisma.project.findMany({
    where: { customerId: { in: customerIds } },
    include: {
      receivables: {
        where: { status: { not: 'WAIVED' } },
        include: {
          payments: { where: { voidedAt: null }, orderBy: { paidAt: 'asc' } },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      },
    },
    orderBy: { code: 'asc' },
  })
}

function buildReconciliation(
  opts: {
    scope: 'contact' | 'company'
    title: string
    subtitle: string
    contacts: CustomerArContactRef[]
    companyName: string | null
    from: Date
    to: Date
  },
  projects: Awaited<ReturnType<typeof loadProjectsForCustomerIds>>
): CustomerReconciliation {
  const payments: ReconciliationPaymentLine[] = []
  let openingOutstanding = 0
  let closingOutstanding = 0
  const openInstallments: ReconciliationOpenLine[] = []

  for (const p of projects) {
    for (const r of p.receivables) {
      const paidBefore = roundMoney(
        r.payments
          .filter((pay) => pay.paidAt.getTime() < opts.from.getTime())
          .reduce((s, pay) => s + pay.amount, 0)
      )
      const paidThroughTo = roundMoney(
        r.payments
          .filter((pay) => pay.paidAt.getTime() <= opts.to.getTime())
          .reduce((s, pay) => s + pay.amount, 0)
      )
      const openAtStart = Math.max(0, roundMoney(r.amount - paidBefore))
      const openAtEnd = Math.max(0, roundMoney(r.amount - paidThroughTo))
      openingOutstanding = roundMoney(openingOutstanding + openAtStart)
      closingOutstanding = roundMoney(closingOutstanding + openAtEnd)

      for (const pay of r.payments) {
        if (pay.paidAt.getTime() < opts.from.getTime()) continue
        if (pay.paidAt.getTime() > opts.to.getTime()) continue
        payments.push({
          id: pay.id,
          paidAt: pay.paidAt,
          paidAtLabel: formatHkDate(pay.paidAt),
          amount: pay.amount,
          method: pay.method,
          note: pay.note,
          batchId: pay.batchId,
          projectCode: p.code,
          projectTitle: p.title,
          receivableLabel: r.label,
        })
      }

      const remNow = Math.max(0, roundMoney(r.amount - r.paidAmount))
      if (remNow > 0) {
        openInstallments.push({
          id: r.id,
          projectCode: p.code,
          projectTitle: p.title,
          label: r.label,
          dueDateLabel: formatHkDate(r.dueDate),
          amount: r.amount,
          paidAmount: r.paidAmount,
          remaining: remNow,
        })
      }
    }
  }

  payments.sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())
  const periodCollected = roundMoney(payments.reduce((s, p) => s + p.amount, 0))

  return {
    scope: opts.scope,
    title: opts.title,
    subtitle: opts.subtitle,
    contacts: opts.contacts,
    companyName: opts.companyName,
    from: opts.from,
    to: opts.to,
    fromLabel: formatHkDate(opts.from),
    toLabel: formatHkDate(opts.to),
    openingOutstanding,
    periodCollected,
    closingOutstanding,
    payments,
    openInstallments,
  }
}

export async function loadContactReconciliation(
  customerId: string,
  fromRaw?: string | null,
  toRaw?: string | null
): Promise<CustomerReconciliation | null> {
  const contact = await prisma.customer.findUnique({ where: { id: customerId } })
  if (!contact) return null
  const { from, to } = resolveReconciliationRange(fromRaw, toRaw)
  const companyName = displayCompanyName(contact.companyName)
  const projects = await loadProjectsForCustomerIds([customerId])
  return buildReconciliation(
    {
      scope: 'contact',
      title: contact.name,
      subtitle: companyName ? `聯絡人歷史對帳 · ${companyName}` : '聯絡人歷史對帳',
      contacts: [
        {
          id: contact.id,
          name: contact.name,
          companyName,
          title: contact.title,
          phone: contact.phone,
          email: contact.email,
        },
      ],
      companyName,
      from,
      to,
    },
    projects
  )
}

export async function loadCompanyNameReconciliation(
  companyQuery: string,
  fromRaw?: string | null,
  toRaw?: string | null
): Promise<CustomerReconciliation | null> {
  const needle = normalizeCompanyName(decodeCompanyNameKey(companyQuery) || companyQuery)
  if (!needle) return null
  const { from, to } = resolveReconciliationRange(fromRaw, toRaw)

  const contacts = await prisma.customer.findMany({
    where: { companyName: { not: null } },
    orderBy: { name: 'asc' },
  })
  const matched = contacts.filter((c) => normalizeCompanyName(c.companyName) === needle)
  if (matched.length === 0) return null

  const display = displayCompanyName(matched[0].companyName) || companyQuery
  const projects = await loadProjectsForCustomerIds(matched.map((c) => c.id))
  return buildReconciliation(
    {
      scope: 'company',
      title: display,
      subtitle: `公司名稱歷史對帳 · ${matched.length} 位聯絡人`,
      contacts: matched.map((c) => ({
        id: c.id,
        name: c.name,
        companyName: displayCompanyName(c.companyName),
        title: c.title,
        phone: c.phone,
        email: c.email,
      })),
      companyName: display,
      from,
      to,
    },
    projects
  )
}

/** Flat receivables for customer payment notice. */
export async function loadContactNoticeReceivables(customerId: string) {
  const projects = await loadProjectsForCustomerIds([customerId])
  return flattenNoticeReceivables(projects)
}

export async function loadCompanyNameNoticeReceivables(companyQuery: string) {
  const needle = normalizeCompanyName(decodeCompanyNameKey(companyQuery) || companyQuery)
  if (!needle) return []
  const contacts = await prisma.customer.findMany({
    where: { companyName: { not: null } },
    select: { id: true, companyName: true },
  })
  const ids = contacts
    .filter((c) => normalizeCompanyName(c.companyName) === needle)
    .map((c) => c.id)
  const projects = await loadProjectsForCustomerIds(ids)
  return flattenNoticeReceivables(projects)
}

function flattenNoticeReceivables(
  projects: Awaited<ReturnType<typeof loadProjectsForCustomerIds>>
) {
  return projects.flatMap((p) =>
    p.receivables.map((r) => ({
      id: r.id,
      label: r.label,
      kind: String(r.kind),
      status: r.status,
      amount: r.amount,
      paidAmount: r.paidAmount,
      dueDate: r.dueDate,
      projectCode: p.code,
      projectTitle: p.title,
    }))
  )
}
