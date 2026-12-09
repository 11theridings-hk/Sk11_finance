import { prisma } from '@/lib/prisma'
import { roundMoney } from '@/lib/money'
import { formatHkDate } from '@/lib/working-days'
import {
  earliestSetupStartsAt,
  resolveProjectCardDate,
} from '@/lib/project-card'

/** Normalize contact companyName for matching / URLs (trim, collapse space, lower). */
export function normalizeCompanyName(raw: string | null | undefined) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export function displayCompanyName(raw: string | null | undefined) {
  const s = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
  return s || null
}

export function companyNameKey(raw: string | null | undefined) {
  const n = normalizeCompanyName(raw)
  if (!n) return null
  return encodeURIComponent(n)
}

export function decodeCompanyNameKey(key: string) {
  try {
    return decodeURIComponent(String(key || '').trim())
  } catch {
    return String(key || '').trim()
  }
}

export type CustomerArInstallment = {
  id: string
  label: string
  status: string
  amount: number
  paidAmount: number
  remaining: number
  dueDateLabel: string
}

export type CustomerArProject = {
  projectId: string
  code: string
  title: string
  status: string
  displayDate: Date | string | null
  companyName: string | null
  customerName: string | null
  ownerName: string | null
  billed: number
  collected: number
  remaining: number
  installments: CustomerArInstallment[]
}

export type CustomerArContactRef = {
  id: string
  name: string
  companyName: string | null
  title: string | null
  phone: string | null
  email: string | null
}

export type CustomerArStatement = {
  scope: 'contact' | 'company'
  title: string
  subtitle: string
  contacts: CustomerArContactRef[]
  projects: CustomerArProject[]
  billed: number
  collected: number
  remaining: number
  companyName: string | null
}

function mapProjects(
  projects: Array<{
    id: string
    code: string
    title: string
    status: string
    startDate?: Date | null
    createdAt?: Date
    customer?: { name: string; companyName: string | null } | null
    owner?: { name: string } | null
    scheduleItems?: Array<{ kind: string; startsAt: Date }>
    receivables: Array<{
      id: string
      label: string
      status: string
      amount: number
      paidAmount: number
      dueDate: Date | null
    }>
  }>
): CustomerArProject[] {
  return projects
    .map((p) => {
      const installments = p.receivables
        .filter((r) => r.status !== 'WAIVED')
        .map((r) => {
          const remaining = Math.max(0, roundMoney(r.amount - r.paidAmount))
          return {
            id: r.id,
            label: r.label,
            status: r.status,
            amount: r.amount,
            paidAmount: r.paidAmount,
            remaining,
            dueDateLabel: formatHkDate(r.dueDate),
          }
        })
      const billed = roundMoney(installments.reduce((s, i) => s + i.amount, 0))
      const collected = roundMoney(installments.reduce((s, i) => s + i.paidAmount, 0))
      return {
        projectId: p.id,
        code: p.code,
        title: p.title,
        status: p.status,
        displayDate: resolveProjectCardDate({
          setupStartsAt: earliestSetupStartsAt(p.scheduleItems),
          startDate: p.startDate,
          createdAt: p.createdAt,
        }),
        companyName: p.customer?.companyName ?? null,
        customerName: p.customer?.name ?? null,
        ownerName: p.owner?.name ?? null,
        billed,
        collected,
        remaining: Math.max(0, roundMoney(billed - collected)),
        installments,
      }
    })
    .filter((p) => p.billed > 0 || p.installments.length > 0)
    .sort((a, b) => a.code.localeCompare(b.code))
}

function totals(projects: CustomerArProject[]) {
  const billed = roundMoney(projects.reduce((s, p) => s + p.billed, 0))
  const collected = roundMoney(projects.reduce((s, p) => s + p.collected, 0))
  return {
    billed,
    collected,
    remaining: Math.max(0, roundMoney(billed - collected)),
  }
}

export async function loadContactArStatement(customerId: string): Promise<CustomerArStatement | null> {
  const contact = await prisma.customer.findUnique({
    where: { id: customerId },
    include: {
      projects: {
        include: {
          receivables: { orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] },
          customer: { select: { name: true, companyName: true } },
          owner: { select: { name: true } },
          scheduleItems: {
            where: { kind: 'SET' },
            select: { kind: true, startsAt: true },
            orderBy: { startsAt: 'asc' },
            take: 1,
          },
        },
        orderBy: { updatedAt: 'desc' },
      },
    },
  })
  if (!contact) return null

  const projects = mapProjects(contact.projects)
  const t = totals(projects)
  const companyName = displayCompanyName(contact.companyName)

  return {
    scope: 'contact',
    title: contact.name,
    subtitle: companyName ? `聯絡人 · ${companyName}` : '聯絡人',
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
    projects,
    ...t,
    companyName,
  }
}

/**
 * Aggregate AR for all contacts whose companyName matches (case-insensitive trim).
 * `companyQuery` is the display or normalized name from URL/search.
 */
export async function loadCompanyNameArStatement(
  companyQuery: string
): Promise<CustomerArStatement | null> {
  const needle = normalizeCompanyName(companyQuery)
  if (!needle) return null

  const contacts = await prisma.customer.findMany({
    where: {
      companyName: { not: null },
    },
    include: {
      projects: {
        include: {
          receivables: { orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] },
          customer: { select: { name: true, companyName: true } },
          owner: { select: { name: true } },
          scheduleItems: {
            where: { kind: 'SET' },
            select: { kind: true, startsAt: true },
            orderBy: { startsAt: 'asc' },
            take: 1,
          },
        },
        orderBy: { updatedAt: 'desc' },
      },
    },
    orderBy: { name: 'asc' },
  })

  const matched = contacts.filter((c) => normalizeCompanyName(c.companyName) === needle)
  if (matched.length === 0) return null

  const display = displayCompanyName(matched[0].companyName) || companyQuery
  const projects = mapProjects(matched.flatMap((c) => c.projects))
  // De-dupe projects if somehow shared (shouldn't be)
  const byId = new Map<string, CustomerArProject>()
  for (const p of projects) byId.set(p.projectId, p)
  const uniqueProjects = [...byId.values()].sort((a, b) => a.code.localeCompare(b.code))
  const t = totals(uniqueProjects)

  return {
    scope: 'company',
    title: display,
    subtitle: `公司名稱 · ${matched.length} 位聯絡人`,
    contacts: matched.map((c) => ({
      id: c.id,
      name: c.name,
      companyName: displayCompanyName(c.companyName),
      title: c.title,
      phone: c.phone,
      email: c.email,
    })),
    projects: uniqueProjects,
    ...t,
    companyName: display,
  }
}

export async function searchCustomerArTargets(query: string, take = 30) {
  const q = query.trim()
  if (!q) {
    return { contacts: [] as CustomerArContactRef[], companies: [] as string[] }
  }

  const contacts = await prisma.customer.findMany({
    where: {
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { companyName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { email: { contains: q, mode: 'insensitive' } },
      ],
    },
    orderBy: [{ companyName: 'asc' }, { name: 'asc' }],
    take,
    select: {
      id: true,
      name: true,
      companyName: true,
      title: true,
      phone: true,
      email: true,
    },
  })

  const companySet = new Map<string, string>()
  for (const c of contacts) {
    const n = normalizeCompanyName(c.companyName)
    const d = displayCompanyName(c.companyName)
    if (n && d && !companySet.has(n)) companySet.set(n, d)
  }

  // Also pull distinct company names matching query even if contact name matched differently
  const companyRows = await prisma.customer.findMany({
    where: { companyName: { contains: q, mode: 'insensitive' } },
    select: { companyName: true },
    take: 80,
  })
  for (const row of companyRows) {
    const n = normalizeCompanyName(row.companyName)
    const d = displayCompanyName(row.companyName)
    if (n && d && !companySet.has(n)) companySet.set(n, d)
  }

  return {
    contacts: contacts.map((c) => ({
      id: c.id,
      name: c.name,
      companyName: displayCompanyName(c.companyName),
      title: c.title,
      phone: c.phone,
      email: c.email,
    })),
    companies: [...companySet.values()].sort((a, b) => a.localeCompare(b)),
  }
}
