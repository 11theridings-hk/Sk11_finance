import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { formatHkd, roundMoney } from '@/lib/money'
import { hkParts } from '@/lib/schedule-hub'
import { formatHkDate, hkStartOfDay } from '@/lib/working-days'
import { appPath } from '@/lib/app-url'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import {
  dispatchWhatsAppReminder,
  listWhatsAppTargetsByRoles,
  type DigestDispatchResult,
} from './dispatch-whatsapp'

/** Upcoming AR/AP window in the daily cash report (calendar days inclusive). */
export const FINANCE_DUE_SOON_DAYS = 7

function dayKeyFrom(d: Date) {
  const hp = hkParts(d)
  return `${hp.year}-${String(hp.month).padStart(2, '0')}-${String(hp.day).padStart(2, '0')}`
}

function remainingOf(amount: number, paidAmount: number) {
  return Math.max(0, roundMoney(amount - paidAmount))
}

async function collectArApSnapshot() {
  const now = new Date()
  const today = hkStartOfDay(now)
  const soonEnd = new Date(today.getTime() + (FINANCE_DUE_SOON_DAYS + 1) * 24 * 60 * 60 * 1000)
  const dayKey = dayKeyFrom(now)

  const [arDueSoon, arOverdue, payables, targets] = await Promise.all([
    prisma.receivable.findMany({
      where: {
        status: { in: ['DUE', 'PARTIAL', 'OVERDUE'] },
        dueDate: { gte: today, lt: soonEnd },
      },
      include: { project: { select: { code: true, title: true } } },
      orderBy: { dueDate: 'asc' },
      take: 80,
    }),
    prisma.receivable.findMany({
      where: {
        status: { notIn: ['PAID', 'WAIVED'] },
        dueDate: { not: null, lt: today },
      },
      include: { project: { select: { code: true, title: true } } },
      orderBy: { dueDate: 'asc' },
      take: 80,
    }),
    prisma.ledgerEntry.findMany({
      where: {
        voidedAt: null,
        type: 'EXPENSE',
        isPayable: true,
        payablePaidAt: null,
      },
      include: { project: { select: { code: true, title: true } } },
      orderBy: [{ payableDueDate: 'asc' }, { date: 'asc' }],
      take: 100,
    }),
    listWhatsAppTargetsByRoles(['ADMIN', 'FINANCE']),
  ])

  const arDueSoonOpen = arDueSoon
    .map((r) => ({ ...r, remaining: remainingOf(r.amount, r.paidAmount) }))
    .filter((r) => r.remaining > 0)
  const arOverdueOpen = arOverdue
    .map((r) => ({ ...r, remaining: remainingOf(r.amount, r.paidAmount) }))
    .filter((r) => r.remaining > 0)

  const apOverdue = payables.filter((p) => p.payableDueDate && p.payableDueDate < today)
  const apDueSoon = payables.filter(
    (p) =>
      p.payableDueDate && p.payableDueDate >= today && p.payableDueDate < soonEnd
  )
  const apNoDue = payables.filter((p) => !p.payableDueDate)

  return {
    dayKey,
    today,
    targets,
    arDueSoonOpen,
    arOverdueOpen,
    apOverdue,
    apDueSoon,
    apNoDue,
    payables,
    arDueSoonTotal: roundMoney(arDueSoonOpen.reduce((s, r) => s + r.remaining, 0)),
    arOverdueTotal: roundMoney(arOverdueOpen.reduce((s, r) => s + r.remaining, 0)),
    apOverdueTotal: roundMoney(apOverdue.reduce((s, p) => s + p.amount, 0)),
    apDueSoonTotal: roundMoney(apDueSoon.reduce((s, p) => s + p.amount, 0)),
    apOpenTotal: roundMoney(payables.reduce((s, p) => s + p.amount, 0)),
  }
}

function buildArApText(snap: Awaited<ReturnType<typeof collectArApSnapshot>>) {
  const lines: string[] = [
    `【應付應收日報 · ${snap.dayKey}】`,
    `應收即將到期（${FINANCE_DUE_SOON_DAYS} 日內）：${snap.arDueSoonOpen.length} 筆 · ${formatHkd(snap.arDueSoonTotal)}`,
    `應收逾期：${snap.arOverdueOpen.length} 筆 · ${formatHkd(snap.arOverdueTotal)}`,
    `應付即將到期（${FINANCE_DUE_SOON_DAYS} 日內）：${snap.apDueSoon.length} 筆 · ${formatHkd(snap.apDueSoonTotal)}`,
    `應付逾期：${snap.apOverdue.length} 筆 · ${formatHkd(snap.apOverdueTotal)}`,
    `應付未付合計：${snap.payables.length} 筆 · ${formatHkd(snap.apOpenTotal)}`,
    '',
  ]

  if (snap.arOverdueOpen.length) {
    lines.push('— 應收逾期 —')
    for (const r of snap.arOverdueOpen.slice(0, 8)) {
      lines.push(
        `· ${r.project.code} ${r.label} · ${formatHkDate(r.dueDate)} · ${formatHkd(r.remaining)}`
      )
    }
    if (snap.arOverdueOpen.length > 8) lines.push(`…另有 ${snap.arOverdueOpen.length - 8} 筆`)
    lines.push('')
  }

  if (snap.arDueSoonOpen.length) {
    lines.push('— 應收即將到期 —')
    for (const r of snap.arDueSoonOpen.slice(0, 8)) {
      lines.push(
        `· ${r.project.code} ${r.label} · ${formatHkDate(r.dueDate)} · ${formatHkd(r.remaining)}`
      )
    }
    if (snap.arDueSoonOpen.length > 8) lines.push(`…另有 ${snap.arDueSoonOpen.length - 8} 筆`)
    lines.push('')
  }

  if (snap.apOverdue.length) {
    lines.push('— 應付逾期 —')
    for (const p of snap.apOverdue.slice(0, 8)) {
      const proj = p.project ? `${p.project.code} ` : ''
      lines.push(
        `· ${proj}${p.category || '支出'} · ${formatHkDate(p.payableDueDate)} · ${formatHkd(p.amount)}`
      )
    }
    if (snap.apOverdue.length > 8) lines.push(`…另有 ${snap.apOverdue.length - 8} 筆`)
    lines.push('')
  }

  if (snap.apDueSoon.length) {
    lines.push('— 應付即將到期 —')
    for (const p of snap.apDueSoon.slice(0, 8)) {
      const proj = p.project ? `${p.project.code} ` : ''
      lines.push(
        `· ${proj}${p.category || '支出'} · ${formatHkDate(p.payableDueDate)} · ${formatHkd(p.amount)}`
      )
    }
    if (snap.apDueSoon.length > 8) lines.push(`…另有 ${snap.apDueSoon.length - 8} 筆`)
    lines.push('')
  }

  if (snap.apNoDue.length) {
    lines.push(`— 應付未設到期日：${snap.apNoDue.length} 筆 —`)
    lines.push('')
  }

  lines.push(`財務頁：${appPath('/finance')}`)
  return truncateWhatsAppText(lines.filter(Boolean).join('\n'))
}

function isEmpty(snap: Awaited<ReturnType<typeof collectArApSnapshot>>) {
  return (
    !snap.arDueSoonOpen.length &&
    !snap.arOverdueOpen.length &&
    !snap.apOverdue.length &&
    !snap.apDueSoon.length &&
    !snap.apNoDue.length
  )
}

/**
 * Daily personal report for ADMIN／財務員:
 * 應收即將到期、應收逾期、應付即將到期、應付逾期／未付摘要。
 */
export async function runFinanceArApDigestPass(opts?: { forceDigestKey?: string }) {
  const snap = await collectArApSnapshot()
  const digestSuffix = opts?.forceDigestKey || snap.dayKey
  const results: DigestDispatchResult[] = []

  if (!isEmpty(snap) && snap.targets.length) {
    const text = buildArApText(snap)
    for (const target of snap.targets) {
      results.push(
        await dispatchWhatsAppReminder({
          idempotencyKey: `finance:ar-ap:digest:${digestSuffix}:${target.address}`,
          eventType: 'CUSTOM',
          targetAddress: target.address,
          text,
        })
      )
    }
  }

  return {
    ok: true as const,
    dayKey: snap.dayKey,
    empty: isEmpty(snap),
    targetCount: snap.targets.length,
    counts: {
      arDueSoon: snap.arDueSoonOpen.length,
      arOverdue: snap.arOverdueOpen.length,
      apDueSoon: snap.apDueSoon.length,
      apOverdue: snap.apOverdue.length,
      apOpen: snap.payables.length,
    },
    totals: {
      arDueSoonTotal: snap.arDueSoonTotal,
      arOverdueTotal: snap.arOverdueTotal,
      apDueSoonTotal: snap.apDueSoonTotal,
      apOverdueTotal: snap.apOverdueTotal,
      apOpenTotal: snap.apOpenTotal,
    },
    results,
    runId: randomUUID().slice(0, 8),
  }
}

export async function previewFinanceArApDigestPass() {
  const snap = await collectArApSnapshot()
  return {
    targetCount: snap.targets.length,
    arDueSoonCount: snap.arDueSoonOpen.length,
    arOverdueCount: snap.arOverdueOpen.length,
    apDueSoonCount: snap.apDueSoon.length,
    apOverdueCount: snap.apOverdue.length,
    apOpenCount: snap.payables.length,
    arOverdueTotal: snap.arOverdueTotal,
    apOverdueTotal: snap.apOverdueTotal,
    empty: isEmpty(snap),
  }
}
