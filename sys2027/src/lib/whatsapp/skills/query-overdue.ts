import { can } from '@/lib/roles'
import { hkStartOfDay } from '@/lib/working-days'
import { listOverdueReceivablesBefore, sumRemaining } from '@/lib/finance-receivables'
import { formatReceivableLines } from '@/lib/whatsapp/format-receivables-text'
import type { WhatsAppSkill } from './types'

export const queryOverdueSkill: WhatsAppSkill = {
  intent: 'query_overdue',
  pillar: 'pull',
  capability: 'viewFinance',
  label: '查逾期未收',
  shortCodes: ['P7'],
  requiresConfirm: false,
  helpText: [
    '【查逾期未收】短代號 P7。例：',
    '· P7',
    '· 逾期應收',
    '',
    '回覆財務應收款頁連結＋各項目付款通知 PDF，並附逾期摘要。',
  ].join('\n'),

  async prepare(actor) {
    if (!can(actor, 'viewFinance')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權查詢逾期應收（需要財務員／管理員）。',
      }
    }

    const before = hkStartOfDay(new Date())
    const rows = await listOverdueReceivablesBefore(before)
    const total = sumRemaining(rows)
    const replyText = formatReceivableLines(rows, {
      title: '逾期未收',
      total,
      emptyLabel: '目前沒有逾期未收。',
      actorName: actor.name,
    })

    return { ok: true, immediate: true, replyText }
  },

  async execute() {
    return { ok: false, replyText: '查詢無需確認。' }
  },
}
