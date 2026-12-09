import { can, canViewProjectReceivables } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd } from '@/lib/money'
import { appPath } from '@/lib/app-url'
import { buildPaymentNoticeDocument } from '@/lib/payment-notice'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import type { AnalyzeResult, WhatsAppSkill } from './types'

async function resolveProject(raw: string) {
  const q = raw.trim()
  if (!q) return null

  const byCode = await prisma.project.findFirst({
    where: { code: { equals: q, mode: 'insensitive' } },
    include: {
      customer: { select: { name: true, companyName: true } },
      receivables: { orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] },
    },
  })
  if (byCode) return byCode

  const matches = await prisma.project.findMany({
    where: {
      OR: [
        { code: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
      ],
    },
    include: {
      customer: { select: { name: true, companyName: true } },
      receivables: { orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] },
    },
    take: 5,
  })
  if (matches.length === 1) return matches[0]
  return matches
}

export const paymentNoticeSkill: WhatsAppSkill = {
  intent: 'payment_notice',
  pillar: 'pull',
  capability: 'viewReceivables',
  label: '付款通知／PDF 連結',
  shortCodes: ['P4'],
  requiresConfirm: false,
  helpText: [
    '【付款通知】短代號 P4。例：',
    '· P4 P-2026-001',
    '· 付款通知 P-2026-001',
    '',
    '回覆付款通知 PDF 列印頁連結（最快下載），並附簡短尚欠摘要。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    if (!can(actor, 'viewReceivables') && !can(actor, 'viewFinance')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權產生付款通知（需要財務員／管理員，或業務員且為該項目負責人）。',
      }
    }

    const projectKey = String(
      analysis.fields.projectCode || analysis.fields.project || analysis.fields.code || ''
    ).trim()
    if (!projectKey) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `${paymentNoticeSkill.helpText}\n\n（請加上項目編號或名稱）`,
      }
    }

    const resolved = await resolveProject(projectKey)
    if (!resolved) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `找不到項目「${projectKey}」。請確認編號後再試。`,
      }
    }
    if (Array.isArray(resolved)) {
      if (!resolved.length) {
        return {
          ok: false,
          kind: 'need_info',
          replyText: `找不到項目「${projectKey}」。請確認編號後再試。`,
        }
      }
      const list = resolved.map((p) => `· ${p.code} ${p.title}`).join('\n')
      return {
        ok: false,
        kind: 'need_info',
        replyText: `找到多個項目，請用完整編號指定：\n${list}`,
      }
    }

    if (!canViewProjectReceivables(actor, resolved.ownerId)) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: `你不是項目 ${resolved.code} 的負責人，無法產生該項目付款通知。`,
      }
    }

    const company = await prisma.companyProfile.findFirst()
    const doc = buildPaymentNoticeDocument({
      project: { id: resolved.id, code: resolved.code, title: resolved.title },
      customer: resolved.customer,
      company,
      receivables: resolved.receivables,
    })

    const pdfUrl = appPath(`/projects/${resolved.id}/payment-notice/print`)
    const replyText = truncateWhatsAppText(
      [
        `【付款通知 PDF】${resolved.code} ${resolved.title}`,
        `用戶：${actor.name}`,
        '',
        '請開啟以下頁面下載／列印 PDF：',
        `· 付款通知 PDF：${pdfUrl}`,
        '',
        '—— 摘要 ——',
        `客戶：${doc.customer?.companyName || doc.customer?.name || '—'}`,
        `尚欠合計：${formatHkd(doc.grandRemaining)}`,
        `請於 ${doc.payByLabel} 前付款（${doc.workingDays} 個工作日）`,
        `已到期未付 ${doc.overdue.length} 筆 · ${formatHkd(doc.overdueTotal)}`,
        `未到期 ${doc.upcoming.length} 筆 · ${formatHkd(doc.upcomingTotal)}`,
      ].join('\n')
    )

    return { ok: true, immediate: true, replyText }
  },

  async execute() {
    return { ok: false, replyText: '付款通知查詢無需確認。' }
  },
}
