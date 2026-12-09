import { formatHkd, roundMoney } from './money'

export type QuoteDocumentData = {
  quote: {
    number: string
    title: string
    status: string
    notes: string | null
    terms: string | null
    paymentMethod: string | null
    workDate?: Date | string | null
    location?: string | null
    createdAt: Date | string
    validUntil: Date | string | null
  }
  lines: Array<{
    description: string
    quantity: number
    unitPrice: number
    amount: number
  }>
  installments: Array<{
    label: string
    percent: number
    amount: number
  }>
  customer: {
    name: string
    companyName: string | null
    title: string | null
    phone: string | null
    email: string | null
    address: string | null
    taxId: string | null
  } | null
  company: {
    companyName: string
    tagline: string | null
    address: string | null
    phone: string | null
    email: string | null
    website: string | null
    bankInfo: string | null
    logoDataUrl: string | null
    watermarkDataUrl: string | null
    footerText: string | null
  } | null
  owner: {
    name: string
    email: string
    phoneDigits: string | null
    roleLabel?: string | null
  } | null
}

export type LabeledField = { label: string; value: string }

export function quoteTotal(lines: QuoteDocumentData['lines']) {
  return roundMoney(lines.reduce((sum, line) => sum + line.amount, 0))
}

export function formatDocDate(value: Date | string | null | undefined) {
  if (!value) return '—'
  const d = typeof value === 'string' ? new Date(value) : value
  return d.toLocaleDateString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

export function customerFields(customer: QuoteDocumentData['customer']): LabeledField[] {
  if (!customer) return [{ label: '客戶 Customer', value: '（未指定／Not specified）' }]
  const fields: LabeledField[] = []
  if (customer.companyName) {
    fields.push({ label: '公司名稱 Company', value: customer.companyName })
  }
  fields.push({
    label: '聯絡人 Contact',
    value: [customer.name, customer.title].filter(Boolean).join(' · ') || '—',
  })
  if (customer.phone) fields.push({ label: '電話 Phone', value: customer.phone })
  if (customer.email) fields.push({ label: '電郵 Email', value: customer.email })
  if (customer.address) fields.push({ label: '地址 Address', value: customer.address })
  if (customer.taxId) {
    fields.push({ label: '商業登記／稅號 BR / Tax ID', value: customer.taxId })
  }
  return fields
}

export function ownerFields(
  owner: QuoteDocumentData['owner'],
  company: QuoteDocumentData['company']
): LabeledField[] {
  if (!owner) {
    return [{ label: '負責人 Person-in-charge', value: '（未指定／Not specified）' }]
  }
  const fields: LabeledField[] = [{ label: '姓名 Name', value: owner.name }]
  const phone = owner.phoneDigits || company?.phone
  if (phone) fields.push({ label: '電話 Phone', value: phone })
  const email = owner.email || company?.email
  if (email) fields.push({ label: '電郵 Email', value: email })
  return fields
}

/** Split terms into printable chunks (by blank line or numbered items). */
export function splitTermsParagraphs(terms: string): string[] {
  const normalized = terms.replace(/\r\n/g, '\n').trim()
  if (!normalized) return []
  const byBlank = normalized.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  if (byBlank.length > 1) return byBlank
  // Fall back: each non-empty line is a block (keeps page breaks cleaner).
  return normalized.split('\n').map((l) => l.trim()).filter(Boolean)
}

export { formatHkd }
