import { can } from '@/lib/roles'
import { hkParts } from '@/lib/schedule-hub'
import { buildPullPdfReply } from '@/lib/whatsapp/pull-pdf'
import type { AnalyzeResult, WhatsAppSkill } from './types'

function monthParamFromFields(fields: Record<string, unknown>) {
  if (typeof fields.month === 'string' && /^\d{4}-\d{2}$/.test(fields.month)) {
    return fields.month
  }
  const offset = Number(fields.monthOffset ?? 0)
  const base = hkParts(new Date())
  const idx = base.year * 12 + (base.month - 1) + (Number.isFinite(offset) ? offset : 0)
  const year = Math.floor(idx / 12)
  const month = (idx % 12) + 1
  return `${year}-${String(month).padStart(2, '0')}`
}

export const openScheduleSkill: WhatsAppSkill = {
  intent: 'open_schedule',
  pillar: 'pull',
  capability: 'viewProjects',
  label: '工作排程 PDF',
  shortCodes: ['P5'],
  requiresConfirm: false,
  helpText: [
    '【工作排程／PDF】短代號 P5。例：',
    '· P5',
    '· P5 本月',
    '· 排程 PDF',
    '',
    '回覆列表／月曆 PDF 列印頁連結（最快下載排程報表）。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    if (!can(actor, 'viewProjects')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權查看工作排程。',
      }
    }

    const month = monthParamFromFields(analysis.fields)
    const qs = new URLSearchParams({ mode: 'month', month })

    return {
      ok: true,
      immediate: true,
      replyText: buildPullPdfReply({
        title: `【工作排程 PDF】${month}`,
        actorName: actor.name,
        links: [
          { label: '列表 PDF', path: `/schedule/print/list?${qs.toString()}` },
          { label: '月曆 PDF', path: `/schedule/print/calendar?${qs.toString()}` },
          { label: '排程總覽（可改篩選再列印）', path: `/schedule?mode=month&month=${month}` },
        ],
        footer: ['亦可回「幫助」查看其他拉取指令。'],
      }),
    }
  },

  async execute() {
    return { ok: false, replyText: '排程查詢無需確認。' }
  },
}
