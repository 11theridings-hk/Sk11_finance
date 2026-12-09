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

function dayKeyFrom(d: Date) {
  const hp = hkParts(d)
  return `${hp.year}-${String(hp.month).padStart(2, '0')}-${String(hp.day).padStart(2, '0')}`
}

/** Previous Hong Kong calendar day [start, end). */
function hkYesterdayRange(now = new Date()) {
  const todayStart = hkStartOfDay(now)
  const from = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000)
  return { from, to: todayStart, dayKey: dayKeyFrom(from) }
}

/**
 * Daily finance movement report for ADMIN／財務員:
 * previous HK-day Ledger income/expense + customer payments received.
 */
export async function runFinanceChangesDigestPass(opts?: { forceDigestKey?: string }) {
  const { from, to, dayKey } = hkYesterdayRange()
  const digestSuffix = opts?.forceDigestKey || dayKey

  const [ledgerRows, payments, targets] = await Promise.all([
    prisma.ledgerEntry.findMany({
      where: { voidedAt: null, date: { gte: from, lt: to } },
      include: { project: { select: { code: true } }, createdBy: { select: { name: true } } },
      orderBy: [{ type: 'asc' }, { createdAt: 'asc' }],
      take: 120,
    }),
    prisma.payment.findMany({
      where: { voidedAt: null, paidAt: { gte: from, lt: to } },
      include: {
        receivable: {
          select: {
            label: true,
            project: { select: { code: true } },
          },
        },
        recordedBy: { select: { name: true } },
      },
      orderBy: { paidAt: 'asc' },
      take: 80,
    }),
    listWhatsAppTargetsByRoles(['ADMIN', 'FINANCE']),
  ])

  const income = ledgerRows.filter((e) => e.type === 'INCOME')
  const expense = ledgerRows.filter((e) => e.type === 'EXPENSE')
  const incomeTotal = roundMoney(income.reduce((s, e) => s + e.amount, 0))
  const expenseTotal = roundMoney(expense.reduce((s, e) => s + e.amount, 0))
  const paymentTotal = roundMoney(payments.reduce((s, p) => s + p.amount, 0))

  const empty = !ledgerRows.length && !payments.length
  const results: DigestDispatchResult[] = []

  if (!empty && targets.length) {
    const lines: string[] = [
      `【財務變動日報 · ${dayKey}】`,
      `Ledger 收入：${income.length} 筆 · ${formatHkd(incomeTotal)}`,
      `Ledger 支出：${expense.length} 筆 · ${formatHkd(expenseTotal)}`,
      `應收收款：${payments.length} 筆 · ${formatHkd(paymentTotal)}`,
      `淨額（收入−支出）：${formatHkd(roundMoney(incomeTotal - expenseTotal))}`,
      '',
    ]

    if (income.length) {
      lines.push('— 收入 —')
      for (const e of income.slice(0, 8)) {
        const proj = e.project?.code ? `${e.project.code} ` : ''
        lines.push(
          `· ${proj}${e.category || '收入'} ${formatHkd(e.amount)}${e.note ? ` · ${e.note.slice(0, 24)}` : ''}`
        )
      }
      if (income.length > 8) lines.push(`…另有 ${income.length - 8} 筆`)
      lines.push('')
    }

    if (expense.length) {
      lines.push('— 支出 —')
      for (const e of expense.slice(0, 8)) {
        const proj = e.project?.code ? `${e.project.code} ` : ''
        const ap = e.isPayable && !e.payablePaidAt ? '（應付）' : ''
        lines.push(
          `· ${proj}${e.category || '支出'} ${formatHkd(e.amount)}${ap}${e.note ? ` · ${e.note.slice(0, 24)}` : ''}`
        )
      }
      if (expense.length > 8) lines.push(`…另有 ${expense.length - 8} 筆`)
      lines.push('')
    }

    if (payments.length) {
      lines.push('— 應收收款 —')
      for (const p of payments.slice(0, 8)) {
        const code = p.receivable.project.code
        lines.push(
          `· ${code} ${p.receivable.label} ${formatHkd(p.amount)} · ${formatHkDate(p.paidAt)}`
        )
      }
      if (payments.length > 8) lines.push(`…另有 ${payments.length - 8} 筆`)
      lines.push('')
    }

    lines.push(`財務頁：${appPath('/finance')}`)
    const text = truncateWhatsAppText(lines.filter(Boolean).join('\n'))

    for (const target of targets) {
      results.push(
        await dispatchWhatsAppReminder({
          idempotencyKey: `finance:changes:digest:${digestSuffix}:${target.address}`,
          eventType: 'CUSTOM',
          targetAddress: target.address,
          text,
        })
      )
    }
  }

  return {
    ok: true as const,
    dayKey,
    empty,
    targetCount: targets.length,
    counts: {
      income: income.length,
      expense: expense.length,
      payments: payments.length,
    },
    totals: { incomeTotal, expenseTotal, paymentTotal },
    results,
    runId: randomUUID().slice(0, 8),
  }
}
