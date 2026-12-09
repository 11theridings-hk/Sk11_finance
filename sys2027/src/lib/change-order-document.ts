import { formatHkd } from './money'
import { changeOrderStatusLabel, changeOrderTypeLabel } from './change-orders'

export type ChangeOrderDocumentData = {
  changeOrder: {
    id: string
    number: string
    type: string
    status: string
    title: string
    description: string | null
    terms: string | null
    remarks: string | null
    amountDelta: number
    createdAt: Date | string
    confirmedAt: Date | string | null
  }
  lines: Array<{
    description: string
    amountDelta: number
  }>
  project: {
    id: string
    code: string
    title: string
  }
  quoteNumber: string | null
  orderNumber: string | null
  customer: {
    name: string
    companyName: string | null
    phone: string | null
    email: string | null
    address: string | null
  } | null
  company: {
    companyName: string
    tagline: string | null
    address: string | null
    phone: string | null
    email: string | null
    logoDataUrl: string | null
    footerText: string | null
  } | null
  createdBy: {
    name: string
    email: string
    phoneDigits: string | null
  } | null
}

export function formatCoDocDate(value: Date | string | null | undefined) {
  if (!value) return '—'
  const d = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

export function formatSignedHkd(amount: number) {
  const abs = formatHkd(Math.abs(amount))
  if (amount > 0) return `+${abs}`
  if (amount < 0) return `−${abs}`
  return abs
}

export { changeOrderStatusLabel, changeOrderTypeLabel, formatHkd }
