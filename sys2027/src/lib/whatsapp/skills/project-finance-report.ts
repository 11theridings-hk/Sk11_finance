import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd } from '@/lib/money'
import { buildProjectFinanceReport } from '@/lib/project-finance-report'
import { buildPullPdfReply } from '@/lib/whatsapp/pull-pdf'
import type { AnalyzeResult, WhatsAppSkill } from './types'

async function resolveProject(raw: string) {
  const q = raw.trim()
  if (!q) return null
  const byCode = await prisma.project.findFirst({
    where: { code: { equals: q, mode: 'insensitive' } },
    select: { id: true, code: true, title: true },
  })
  if (byCode) return byCode
  const matches = await prisma.project.findMany({
    where: {
      OR: [
        { code: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
      ],
    },
    select: { id: true, code: true, title: true },
    take: 5,
  })
  if (matches.length === 1) return matches[0]
  return matches
}

export const projectFinanceReportSkill: WhatsAppSkill = {
  intent: 'project_finance_report',
  pillar: 'pull',
  capability: 'viewFinance',
  label: '項目財務報告 PDF',
  shortCodes: ['P2'],
  requiresConfirm: false,
  helpText: [
    '【項目財務報告】短代號 P2。例：',
    '· P2 P-2026-001',
    '· 財務報告 P-2026-001',
    '· 項目盈虧 P-xxx',
    '',
    '回覆項目財務報告 PDF 列印頁連結（與網頁同一報表）。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    if (!can(actor, 'viewFinance')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權查閱項目財務報告（需要財務員／管理員）。',
      }
    }

    const projectKey = String(
      analysis.fields.projectCode || analysis.fields.project || analysis.fields.code || ''
    ).trim()
    if (!projectKey) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: [
          '明白，你想睇【項目財務報告】。',
          '請回覆項目編號，例如：',
          '· P2 P-2026-001',
          '· 項目財報 P-2026-001',
          '',
          '唔記得編號可先回 P8 列出進行中項目。',
        ].join('\n'),
      }
    }

    const resolved = await resolveProject(projectKey)
    if (!resolved) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `找不到項目「${projectKey}」。`,
      }
    }
    if (Array.isArray(resolved)) {
      if (!resolved.length) {
        return { ok: false, kind: 'need_info', replyText: `找不到項目「${projectKey}」。` }
      }
      return {
        ok: false,
        kind: 'need_info',
        replyText: `找到多個項目，請用完整編號：\n${resolved
          .map((p) => `· ${p.code} ${p.title}`)
          .join('\n')}`,
      }
    }

    const project = await prisma.project.findUnique({
      where: { id: resolved.id },
      include: {
        customer: { select: { name: true, companyName: true } },
        order: {
          include: {
            quote: {
              select: { number: true, lines: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
        changeOrders: { where: { status: 'CONFIRMED' }, orderBy: { createdAt: 'asc' } },
        receivables: {
          orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
          include: {
            payments: { where: { voidedAt: null }, orderBy: { paidAt: 'asc' } },
          },
        },
        ledgerEntries: { where: { voidedAt: null }, orderBy: { date: 'asc' } },
      },
    })
    if (!project) {
      return { ok: false, kind: 'need_info', replyText: `找不到項目「${projectKey}」。` }
    }

    const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
    const data = buildProjectFinanceReport({
      project: {
        id: project.id,
        code: project.code,
        title: project.title,
        status: project.status,
      },
      customer: project.customer,
      company,
      quoteNumber: project.order?.quote?.number || null,
      quoteLines: (project.order?.quote?.lines || []).map((l) => ({
        id: l.id,
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        amount: l.amount,
      })),
      changeOrders: project.changeOrders.map((c) => ({
        id: c.id,
        number: c.number,
        title: c.title,
        type: c.type,
        status: c.status,
        amountDelta: c.amountDelta,
      })),
      receivables: project.receivables.map((r) => ({
        id: r.id,
        label: r.label,
        status: r.status,
        amount: r.amount,
        paidAmount: r.paidAmount,
        dueDate: r.dueDate,
        payments: r.payments,
      })),
      ledgerEntries: project.ledgerEntries.map((e) => ({
        id: e.id,
        type: e.type,
        date: e.date,
        amount: e.amount,
        category: e.category,
        note: e.note,
        reducesReceivable: e.reducesReceivable,
        isPayable: e.isPayable,
        payablePaidAt: e.payablePaidAt,
      })),
    })

    return {
      ok: true,
      immediate: true,
      replyText: buildPullPdfReply({
        title: `【項目財務報告】${data.project.code} ${data.project.title}`,
        actorName: actor.name,
        links: [
          {
            label: '財務報告 PDF',
            path: `/projects/${project.id}/finance-report/print`,
          },
        ],
        summaryLines: [
          `合約 ${formatHkd(data.contractTotal)} · 應收尚欠 ${formatHkd(data.receivableOutstanding)}`,
          `現金盈虧 ${formatHkd(data.cashProfit)}`,
        ],
      }),
    }
  },

  async execute() {
    return { ok: false, replyText: '財務報告查詢無需確認。' }
  },
}
