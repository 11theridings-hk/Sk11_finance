import { roundMoney } from '@/lib/money'

export const CHANGE_ORDER_TYPES = [
  { value: 'ADD', label: '後加（加錢）' },
  { value: 'OMIT', label: '減單（減錢）' },
  { value: 'CHANGE', label: '變更（可加可減）' },
] as const

export type ChangeOrderTypeValue = (typeof CHANGE_ORDER_TYPES)[number]['value']

export function changeOrderTypeLabel(type: string) {
  return CHANGE_ORDER_TYPES.find((t) => t.value === type)?.label || type
}

export function changeOrderStatusLabel(status: string) {
  if (status === 'PENDING') return '待確認'
  if (status === 'CONFIRMED') return '已確認'
  if (status === 'VOID') return '已作廢'
  return status
}

/** Normalize line deltas into a single signed amountDelta for the header. */
export function signedAmountDelta(
  type: ChangeOrderTypeValue,
  lineAmounts: number[]
): number {
  const raw = roundMoney(lineAmounts.reduce((s, n) => s + (Number(n) || 0), 0))
  if (type === 'ADD') return Math.abs(raw)
  if (type === 'OMIT') return -Math.abs(raw)
  return raw
}

export function nextChangeOrderNumber(existingCount: number) {
  const n = existingCount + 1
  return `CO-${String(n).padStart(3, '0')}`
}
