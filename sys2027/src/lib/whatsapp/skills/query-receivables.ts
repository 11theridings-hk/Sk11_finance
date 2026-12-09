import { can } from '@/lib/roles'
import {
  hkMonthRange,
  listReceivablesDueInRange,
  monthLabel,
  parseMonthParam,
  shiftMonth,
  sumRemaining,
  hkParts,
} from '@/lib/finance-receivables'
import { formatReceivableLines } from '@/lib/whatsapp/format-receivables-text'
import type { AnalyzeResult, WhatsAppSkill } from './types'

function resolveYearMonth(fields: Record<string, unknown>) {
  if (typeof fields.month === 'string' && /^\d{4}-\d{2}$/.test(fields.month)) {
    return parseMonthParam(fields.month)
  }
  const offset = Number(fields.monthOffset ?? 0)
  const base = hkParts(new Date())
  return shiftMonth(base.year, base.month, Number.isFinite(offset) ? offset : 0)
}

export const queryReceivablesSkill: WhatsAppSkill = {
  intent: 'query_receivables',
  pillar: 'pull',
  capability: 'viewFinance',
  label: '查本月／下月應收',
  shortCodes: ['P6'],
  requiresConfirm: false,
  helpText: [
    '【查應收款】短代號 P6。例：',
    '· P6',
    '· P6 下月',
    '· P6 2026-04',
    '· 本月應收',
    '',
    '回覆財務應收款頁連結＋各項目付款通知 PDF，並附尚欠摘要。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    if (!can(actor, 'viewFinance')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權查詢應收款（需要財務員／管理員）。',
      }
    }

    const { year, month } = resolveYearMonth(analysis.fields)
    const { from, to } = hkMonthRange(year, month)
    const rows = await listReceivablesDueInRange(from, to)
    const total = sumRemaining(rows)
    const monthParam = `${year}-${String(month).padStart(2, '0')}`
    const replyText = formatReceivableLines(rows, {
      title: `${monthLabel(year, month)}到期應收`,
      total,
      emptyLabel: '此月沒有尚欠的到期應收。',
      month: monthParam,
      actorName: actor.name,
    })

    return { ok: true, immediate: true, replyText }
  },

  async execute() {
    return { ok: false, replyText: '查詢無需確認。' }
  },
}
