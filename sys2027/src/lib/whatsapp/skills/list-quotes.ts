import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd } from '@/lib/money'
import { appPath } from '@/lib/app-url'
import { buildPullPdfReply } from '@/lib/whatsapp/pull-pdf'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import type { AnalyzeResult, WhatsAppSkill } from './types'

async function resolveQuote(raw: string) {
  const q = raw.trim()
  if (!q) return null
  const byNumber = await prisma.quote.findFirst({
    where: { number: { equals: q, mode: 'insensitive' } },
    select: {
      id: true,
      number: true,
      title: true,
      status: true,
      customer: { select: { name: true, companyName: true } },
      lines: { select: { amount: true } },
    },
  })
  if (byNumber) return byNumber
  const matches = await prisma.quote.findMany({
    where: {
      OR: [
        { number: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
      ],
    },
    select: {
      id: true,
      number: true,
      title: true,
      status: true,
      customer: { select: { name: true, companyName: true } },
      lines: { select: { amount: true } },
    },
    take: 5,
  })
  if (matches.length === 1) return matches[0]
  return matches
}

export const listQuotesSkill: WhatsAppSkill = {
  intent: 'list_quotes',
  pillar: 'pull',
  capability: 'viewQuotes',
  label: '報價清單／報價 PDF',
  shortCodes: ['P3'],
  requiresConfirm: false,
  helpText: [
    '【報價／PDF】短代號 P3。例：',
    '· P3',
    '· P3 Q-2026-0001',
    '· 報價單 Q-2026-0001',
    '',
    '有單號 → 直接開該報價 PDF 列印頁；無單號 → 最近報價＋各張 PDF 連結。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    if (!can(actor, 'viewQuotes')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權查看報價清單（需要業務員／財務員／管理員）。',
      }
    }

    const quoteKey = String(
      analysis.fields.quoteNumber || analysis.fields.quote || analysis.fields.number || ''
    ).trim()

    if (quoteKey) {
      const resolved = await resolveQuote(quoteKey)
      if (!resolved) {
        return {
          ok: false,
          kind: 'need_info',
          replyText: `找不到報價「${quoteKey}」。可回「報價清單」查看最近單號。`,
        }
      }
      if (Array.isArray(resolved)) {
        if (!resolved.length) {
          return {
            ok: false,
            kind: 'need_info',
            replyText: `找不到報價「${quoteKey}」。`,
          }
        }
        return {
          ok: false,
          kind: 'need_info',
          replyText: `找到多張報價，請用完整單號：\n${resolved
            .map((q) => `· ${q.number} ${q.title}`)
            .join('\n')}`,
        }
      }

      const total = resolved.lines.reduce((s, l) => s + Number(l.amount || 0), 0)
      const cust =
        resolved.customer?.companyName || resolved.customer?.name || '（無客戶）'
      return {
        ok: true,
        immediate: true,
        replyText: buildPullPdfReply({
          title: `【報價單 PDF】${resolved.number} ${resolved.title}`,
          actorName: actor.name,
          links: [
            { label: '報價 PDF（列印／下載）', path: `/quotes/${resolved.id}/print` },
            { label: '報價詳情頁', path: `/quotes/${resolved.id}` },
          ],
          summaryLines: [`${cust} · ${resolved.status} · ${formatHkd(total)}`],
        }),
      }
    }

    const quotes = await prisma.quote.findMany({
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: {
        id: true,
        number: true,
        title: true,
        status: true,
        customer: { select: { name: true, companyName: true } },
        lines: { select: { amount: true } },
      },
    })

    if (!quotes.length) {
      return {
        ok: true,
        immediate: true,
        replyText: '【報價清單】暫無報價。',
      }
    }

    const lines = [
      `【報價清單／PDF】最近 ${quotes.length} 張`,
      `用戶：${actor.name}`,
      '',
      '點連結開啟 PDF 列印頁：',
      '',
      ...quotes.map((q, i) => {
        const total = q.lines.reduce((s, l) => s + Number(l.amount || 0), 0)
        const cust =
          q.customer?.companyName || q.customer?.name
            ? q.customer.companyName || q.customer.name
            : '（無客戶）'
        return `${i + 1}. ${q.number} ${q.title}\n   ${cust} · ${q.status} · ${formatHkd(total)}\n   PDF：${appPath(`/quotes/${q.id}/print`)}`
      }),
      '',
      `全部報價：${appPath('/quotes')}`,
      '指定單張：回「報價單 Q-xxxx」',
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
