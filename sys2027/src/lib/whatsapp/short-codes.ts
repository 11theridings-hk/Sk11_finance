import { listAllSkills } from '@/lib/whatsapp/skills/registry'
import type { AnalyzeResult, WhatsAppIntent } from '@/lib/whatsapp/skills/types'

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

type CodeEntry = { code: string; intent: WhatsAppIntent }

function allCodeEntries(): CodeEntry[] {
  const entries: CodeEntry[] = []
  for (const skill of listAllSkills()) {
    for (const raw of skill.shortCodes || []) {
      const code = String(raw || '').trim()
      if (!code) continue
      entries.push({ code, intent: skill.intent })
    }
  }
  // Longest first so P1 wins over P, U1 over U.
  entries.sort((a, b) => b.code.length - a.code.length || a.code.localeCompare(b.code))
  return entries
}

function lineField(text: string, labels: string[]) {
  const lines = text.split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    for (const label of labels) {
      const re = new RegExp(`^${escapeRegExp(label)}\\s*[:：]?\\s*(.*)$`, 'i')
      const m = trimmed.match(re)
      if (!m) continue
      const value = (m[1] || '').trim()
      if (!value) continue
      return value
    }
  }
  return ''
}

function extractMonthFields(text: string): { month?: string; monthOffset?: number } {
  const ym = text.match(/(20\d{2})\s*[-/年]\s*(\d{1,2})\s*月?/)
  if (ym) {
    return { month: `${ym[1]}-${String(Number(ym[2])).padStart(2, '0')}` }
  }
  if (/下下?個?月|next\s*month/i.test(text)) return { monthOffset: 1 }
  if (/上個?月|last\s*month|prev/i.test(text)) return { monthOffset: -1 }
  if (/本月|這個月|今個月|this\s*month/i.test(text)) return { monthOffset: 0 }
  return { monthOffset: 0 }
}

function extractProjectKey(text: string): string {
  const labeled = lineField(text, ['項目編號', '項目', '編號', 'project', 'code'])
  if (labeled) {
    return labeled
      .replace(/^(付款通知|財務報告|財務報表|項目盈虧|盈虧|生成|查詢|查)\s*/i, '')
      .trim()
  }
  const codeLike = text.match(/\b([A-Z]{1,5}-?\d{2,}[\w\-]*)\b/)
  if (codeLike?.[1] && !/^Q-/i.test(codeLike[1])) return codeLike[1]
  return ''
}

function extractQuoteKey(text: string): string {
  const labeled = lineField(text, ['報價單', '報價編號', '報價號', 'quote'])
  if (labeled) return labeled.replace(/^(PDF|pdf|列印)\s*/i, '').trim()
  const q = text.match(/\b(Q-\d{4}-\d+)\b/i)
  if (q?.[1]) return q[1]
  return ''
}

function extractCompanyPeriodFields(text: string): Record<string, unknown> {
  if (
    (/(20\d{2})\s*年/.test(text) || /全年|整年|本年|今年|this\s*year/i.test(text)) &&
    !/\d{1,2}\s*月/.test(text) &&
    !/本月|上月|下月|這個月|今個月/i.test(text)
  ) {
    const y = text.match(/(20\d{2})\s*年/)
    if (y) return { mode: 'year', year: Number(y[1]) }
    return { mode: 'year' }
  }
  return { mode: 'month', ...extractMonthFields(text) }
}

function fieldsForIntent(intent: WhatsAppIntent, rest: string): {
  fields: Record<string, unknown>
  missing: string[]
} {
  const t = rest.trim()
  switch (intent) {
    case 'company_finance_report':
      return { fields: extractCompanyPeriodFields(t || '本月'), missing: [] }
    case 'project_finance_report': {
      const projectCode = extractProjectKey(t)
      return {
        fields: { projectCode },
        missing: projectCode ? [] : ['projectCode'],
      }
    }
    case 'payment_notice': {
      const projectCode = extractProjectKey(t)
      return {
        fields: { projectCode },
        missing: projectCode ? [] : ['projectCode'],
      }
    }
    case 'list_quotes': {
      const quoteNumber = extractQuoteKey(t)
      return {
        fields: quoteNumber ? { quoteNumber } : {},
        missing: [],
      }
    }
    case 'open_schedule':
    case 'query_receivables':
      return { fields: extractMonthFields(t || '本月'), missing: [] }
    case 'create_contact': {
      const name = lineField(t, ['聯絡人', '姓名', 'name']) || t.split(/\n/)[0]?.trim() || ''
      const companyName = lineField(t, ['公司名', '公司名稱', '公司', 'company'])
      const phone = lineField(t, ['電話', '手機', 'phone', 'tel']).replace(/\s+/g, '')
      const email = lineField(t, ['email', 'e-mail', '電郵', '郵箱']).replace(/\s+/g, '')
      const note = lineField(t, ['備註', '备注', 'note', 'remark'])
      // Bare "U2" with no name → need_info path via missing
      const looksLikeName =
        Boolean(name) &&
        !/^(公司|電話|email|電郵|備註)/i.test(name) &&
        name.length >= 1
      return {
        fields: {
          name: looksLikeName ? name : '',
          companyName,
          phone,
          email,
          note,
        },
        missing: looksLikeName ? [] : ['name'],
      }
    }
    case 'record_payment': {
      const projectCode = extractProjectKey(t)
      const amountRaw =
        lineField(t, ['金額', '收款', 'amount']) ||
        (t.match(/(?:HK\$|HKD|\$)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:元|蚊)?/i)?.[1] ||
          '')
      const amount = amountRaw.replace(/,/g, '')
      const receivableLabel = lineField(t, ['期數', '應收', 'label', 'installment'])
      const paidAt =
        lineField(t, ['日期', '收款日', 'paidAt', 'date']).match(/(\d{4}-\d{2}-\d{2})/)?.[1] ||
        lineField(t, ['日期', '收款日', 'paidAt', 'date'])
      const method = lineField(t, ['方法', '付款方法', 'method'])
      const note = lineField(t, ['備註', '备注', 'note', 'remark'])
      const missing = [
        !projectCode ? 'projectCode' : '',
        !(Number(amount) > 0) ? 'amount' : '',
      ].filter(Boolean)
      return {
        fields: { projectCode, amount, receivableLabel, paidAt, method, note },
        missing,
      }
    }
    case 'add_project_update': {
      const projectCode =
        extractProjectKey(t) || (t.match(/^([A-Za-z0-9][\w\-./]*)\s+/)?.[1] || '')
      let body = lineField(t, ['內容', '日誌', '更新', 'body', 'content', 'note'])
      if (!body && projectCode) {
        body = t.replace(new RegExp(`^${escapeRegExp(projectCode)}\\s*`), '').trim()
      } else if (!body) {
        body = t
      }
      const missing = [
        !projectCode ? 'projectCode' : '',
        !body ? 'body' : '',
      ].filter(Boolean)
      return { fields: { projectCode, body }, missing }
    }
    case 'reset_password': {
      const labeled = lineField(t, ['密碼', '新密碼', 'password', 'newPassword'])
      const password = (labeled || t).trim()
      return { fields: password ? { password } : {}, missing: [] }
    }
    default:
      return { fields: {}, missing: [] }
  }
}

/**
 * Match a leading short code (P1, U2, …). Returns null if the message
 * does not start with a registered code.
 */
export function matchShortCodeIntent(text: string): AnalyzeResult | null {
  const t = text.trim()
  if (!t) return null

  for (const { code, intent } of allCodeEntries()) {
    const re = new RegExp(`^${escapeRegExp(code)}(?:\\s*[:：]\\s*|\\s+|$)([\\s\\S]*)`, 'i')
    const m = t.match(re)
    if (!m) continue
    // Require word boundary for alphanumeric codes: "P10" must not match "P1".
    // Already handled by longest-first + full code match; also reject if next char is alnum.
    const afterCode = t.slice(code.length)
    if (/^[A-Za-z0-9]/.test(afterCode)) continue

    const rest = (m[1] || '').trim()
    const { fields, missing } = fieldsForIntent(intent, rest)
    return {
      intent,
      confidence: 0.98,
      fields,
      missing,
      notes: `short_code:${code}`,
    }
  }
  return null
}
