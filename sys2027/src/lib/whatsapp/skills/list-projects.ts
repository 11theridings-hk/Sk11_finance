import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { appPath } from '@/lib/app-url'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import type { AnalyzeResult, WhatsAppSkill } from './types'

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: '進行中',
  ON_HOLD: '暫停',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}

export const listProjectsSkill: WhatsAppSkill = {
  intent: 'list_projects',
  pillar: 'pull',
  capability: 'viewProjects',
  label: '項目清單',
  shortCodes: ['P8'],
  requiresConfirm: false,
  helpText: [
    '【項目清單】短代號 P8。例：',
    '· P8',
    '· 項目清單',
    '',
    '預設列出進行中／暫停項目（與網頁項目頁一致）。',
  ].join('\n'),

  async prepare(actor, _analysis: AnalyzeResult) {
    if (!can(actor, 'viewProjects')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權查看項目清單。',
      }
    }

    const projects = await prisma.project.findMany({
      where: { status: { in: ['ACTIVE', 'ON_HOLD'] } },
      orderBy: { updatedAt: 'desc' },
      take: 30,
      select: {
        code: true,
        title: true,
        status: true,
        customer: { select: { name: true, companyName: true } },
      },
    })

    if (!projects.length) {
      return {
        ok: true,
        immediate: true,
        replyText: '【項目清單】目前沒有進行中／暫停項目。',
      }
    }

    const lines = [
      `【項目清單】進行中／暫停 · 共 ${projects.length} 個（最多顯示 30）`,
      '',
      ...projects.map((p, i) => {
        const cust =
          p.customer?.companyName || p.customer?.name
            ? ` · ${p.customer.companyName || p.customer.name}`
            : ''
        return `${i + 1}. ${p.code} ${p.title}\n   ${STATUS_LABEL[p.status] || p.status}${cust}`
      }),
      '',
      `網頁：${appPath('/projects')}`,
    ]

    return {
      ok: true,
      immediate: true,
      replyText: truncateWhatsAppText(lines.join('\n')),
    }
  },

  async execute() {
    return { ok: false, replyText: '查詢無需確認。' }
  },
}
