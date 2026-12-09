import { roundMoney } from './money'

export type InstallmentInput = {
  label: string
  percent: number
  amount?: number
}

export type InstallmentRow = {
  label: string
  percent: number
  amount: number
}

/**
 * Keep head rows as stored (do NOT re-derive amount↔percent here —
 * that caused typing 1000 to collapse into tiny %-driven amounts).
 * Last row always = remaining money / %.
 */
export function applyRemainder(
  items: Array<{ label: string; percent?: number; amount?: number }>,
  quoteTotal: number
): InstallmentRow[] {
  const safeTotal = roundMoney(Math.max(0, quoteTotal))
  if (!items.length) {
    return [{ label: '完工／尾數', percent: 100, amount: safeTotal }]
  }

  const lastLabel = String(items[items.length - 1]?.label || '完工／尾數').trim() || '完工／尾數'
  const head = items.slice(0, -1).map((item) => {
    const amount = roundMoney(Math.max(0, Number(item.amount) || 0))
    // Preserve up to 4dp on % so amount-driven rows (e.g. 1000 / 24000) do not collapse.
    const rawPercent = Math.max(0, Number(item.percent) || 0)
    const percent = Math.round((rawPercent + Number.EPSILON) * 10000) / 10000
    return {
      label: String(item.label || '').trim() || '期數',
      percent,
      amount,
    }
  })

  const usedAmount = roundMoney(head.reduce((sum, item) => sum + item.amount, 0))
  const remAmount = roundMoney(safeTotal - usedAmount)
  const remPercent =
    safeTotal > 0
      ? Math.round(((remAmount / safeTotal) * 100 + Number.EPSILON) * 10000) / 10000
      : Math.round((100 - head.reduce((s, i) => s + i.percent, 0) + Number.EPSILON) * 10000) / 10000

  return [
    ...head,
    {
      label: lastLabel,
      percent: remPercent,
      amount: remAmount,
    },
  ]
}

/** When quote total changes, keep each head % and refresh amounts from %. */
export function resyncAmountsFromPercents(items: InstallmentRow[], quoteTotal: number): InstallmentRow[] {
  if (!items.length) return applyRemainder([], quoteTotal)
  const last = items[items.length - 1]
  const head = items.slice(0, -1).map((item) => {
    const percent = Math.round((Math.max(0, Number(item.percent) || 0) + Number.EPSILON) * 10000) / 10000
    return {
      label: item.label,
      percent,
      amount: roundMoney((Math.max(0, quoteTotal) * percent) / 100),
    }
  })
  return applyRemainder([...head, last], quoteTotal)
}

export function setInstallmentPercent(
  items: InstallmentRow[],
  index: number,
  percent: number,
  quoteTotal: number
): InstallmentRow[] {
  if (index < 0 || index >= items.length - 1) return applyRemainder(items, quoteTotal)
  const p = roundMoney(Math.max(0, Number(percent) || 0))
  const amount = roundMoney((Math.max(0, quoteTotal) * p) / 100)
  const next = items.map((item, i) => (i === index ? { ...item, percent: p, amount } : item))
  return applyRemainder(next, quoteTotal)
}

export function setInstallmentAmount(
  items: InstallmentRow[],
  index: number,
  amount: number,
  quoteTotal: number
): InstallmentRow[] {
  if (index < 0 || index >= items.length - 1) return applyRemainder(items, quoteTotal)
  const safeTotal = Math.max(0, quoteTotal)
  const a = roundMoney(Math.max(0, Number(amount) || 0))
  // Keep more precision while typing small amounts vs large totals (avoid 10→0.04%→9.6 loop).
  const percent =
    safeTotal > 0 ? Math.round(((a / safeTotal) * 100 + Number.EPSILON) * 10000) / 10000 : 0
  const next = items.map((item, i) => (i === index ? { ...item, amount: a, percent } : item))
  return applyRemainder(next, quoteTotal)
}

export function setInstallmentLabel(items: InstallmentRow[], index: number, label: string): InstallmentRow[] {
  return items.map((item, i) => (i === index ? { ...item, label } : item))
}

/** Insert a new editable stage before the final remainder row. */
export function addInstallmentBeforeFinal(items: InstallmentRow[], quoteTotal: number): InstallmentRow[] {
  const base = items.length ? items : applyRemainder([], quoteTotal)
  const last = base[base.length - 1]
  const head = base.slice(0, -1)
  return applyRemainder([...head, { label: '新一期', percent: 0, amount: 0 }, last], quoteTotal)
}

export function removeInstallment(items: InstallmentRow[], index: number, quoteTotal: number): InstallmentRow[] {
  if (items.length <= 1) return items
  if (index >= items.length - 1) {
    if (items.length === 1) return items
    return applyRemainder(items.slice(0, -2).concat(items[items.length - 1]), quoteTotal)
  }
  return applyRemainder(
    items.filter((_, i) => i !== index),
    quoteTotal
  )
}

export function normalizeInstallments(
  items: InstallmentInput[],
  quoteTotal: number
): Array<{ label: string; percent: number; amount: number; sortOrder: number }> {
  // On save: prefer amount→% when amount is set (typed money wins); else %→amount.
  const prepared = items.map((item, index, arr) => {
    const isFinal = index === arr.length - 1
    if (isFinal) return { label: item.label, percent: Number(item.percent) || 0, amount: Number(item.amount) || 0 }
    const hasAmount = item.amount != null && Number.isFinite(Number(item.amount)) && Number(item.amount) > 0
    const hasPercent = Number(item.percent) > 0
    if (hasAmount) {
      const amount = roundMoney(Number(item.amount))
      const percent =
        quoteTotal > 0 ? Math.round(((amount / quoteTotal) * 100 + Number.EPSILON) * 10000) / 10000 : 0
      return { label: item.label, percent, amount }
    }
    if (hasPercent) {
      const percent = roundMoney(Number(item.percent))
      const amount = roundMoney((quoteTotal * percent) / 100)
      return { label: item.label, percent, amount }
    }
    return { label: item.label, percent: 0, amount: 0 }
  })

  const synced = applyRemainder(prepared, quoteTotal)
  return synced.map((item, index) => ({
    ...item,
    sortOrder: index + 1,
  }))
}

export function installmentPercentTotal(items: Array<{ percent: number }>) {
  return roundMoney(items.reduce((sum, item) => sum + (Number(item.percent) || 0), 0))
}

export function assertInstallmentsComplete(items: Array<{ percent: number; amount?: number }>) {
  const total = installmentPercentTotal(items)
  if (Math.abs(total - 100) > 0.05) {
    throw new Error(`付款期數百分比合計須為 100%（目前 ${total}%）`)
  }
  const negative = items.some(
    (item) => (Number(item.percent) || 0) < -0.01 || (Number(item.amount) || 0) < -0.01
  )
  if (negative) {
    throw new Error('前幾期合計已超過 100%／總額，請調低後再儲存')
  }
}

export const DEFAULT_INSTALLMENTS: InstallmentInput[] = [
  { label: '訂金', percent: 40 },
  { label: '開工前', percent: 30 },
  { label: '完工／尾數', percent: 30 },
]
