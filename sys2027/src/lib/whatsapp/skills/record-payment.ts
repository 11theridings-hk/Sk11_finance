import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd, roundMoney } from '@/lib/money'
import { hkTodayYmd } from '@/lib/hk-date-input'
import { recordPaymentForActor } from '@/lib/receivable-payments'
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

function openRemaining(amount: number, paidAmount: number) {
  return roundMoney(Math.max(0, amount - paidAmount))
}

export const recordPaymentSkill: WhatsAppSkill = {
  intent: 'record_payment',
  pillar: 'upload',
  capability: 'manageFinance',
  label: '登記收款',
  shortCodes: ['U3'],
  helpText: [
    '【登記收款】短代號 U3。例：',
    'U3',
    '項目：P-2026-001',
    '期數：訂金',
    '金額：10000',
    '',
    '系統會先回摘要，回「確認」才入帳（同步寫 Payment＋Ledger）。',
    '期數可省略：若該項目只有一筆尚欠會自動選取。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    if (!can(actor, 'manageFinance')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權登記收款（需要財務員／管理員）。',
      }
    }

    const projectKey = String(
      analysis.fields.projectCode || analysis.fields.project || analysis.fields.code || ''
    ).trim()
    if (!projectKey) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `${recordPaymentSkill.helpText}\n\n（尚缺：項目編號）`,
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

    const amountRaw = analysis.fields.amount
    const amount = roundMoney(Number(amountRaw))
    if (!(amount > 0)) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `${recordPaymentSkill.helpText}\n\n（尚缺／無效：金額）`,
      }
    }

    const labelHint = String(
      analysis.fields.receivableLabel || analysis.fields.label || analysis.fields.installment || ''
    ).trim()

    const receivables = await prisma.receivable.findMany({
      where: {
        projectId: resolved.id,
        status: { notIn: ['PAID', 'WAIVED'] },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    })
    const open = receivables
      .map((r) => ({ ...r, remaining: openRemaining(r.amount, r.paidAmount) }))
      .filter((r) => r.remaining > 0)

    if (!open.length) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `項目 ${resolved.code} 目前沒有尚欠應收可入帳。`,
      }
    }

    let chosen = open[0]
    if (labelHint) {
      const hit = open.find(
        (r) =>
          r.label === labelHint ||
          r.label.includes(labelHint) ||
          labelHint.includes(r.label)
      )
      if (!hit) {
        const list = open
          .map((r) => `· ${r.label} 尚欠 ${formatHkd(r.remaining)}`)
          .join('\n')
        return {
          ok: false,
          kind: 'need_info',
          replyText: `找不到期數「${labelHint}」。可選：\n${list}`,
        }
      }
      chosen = hit
    } else if (open.length > 1) {
      const list = open
        .map((r) => `· ${r.label} 尚欠 ${formatHkd(r.remaining)}`)
        .join('\n')
      return {
        ok: false,
        kind: 'need_info',
        replyText: `請指定期數（尚有多筆未收）：\n${list}\n\n例：期數：${open[0].label}`,
      }
    }

    if (amount > chosen.remaining + 0.009) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `金額 ${formatHkd(amount)} 超過「${chosen.label}」尚欠 ${formatHkd(chosen.remaining)}。`,
      }
    }

    const paidAt = String(analysis.fields.paidAt || analysis.fields.date || '').trim() || hkTodayYmd()
    const method = String(analysis.fields.method || '').trim() || null
    const note = String(analysis.fields.note || analysis.fields.remark || '').trim() || null

    const payload = {
      projectId: resolved.id,
      receivableId: chosen.id,
      amount,
      paidAt,
      method,
      note,
      projectCode: resolved.code,
      projectTitle: resolved.title,
      receivableLabel: chosen.label,
    }

    return {
      ok: true,
      intent: 'record_payment',
      payload,
      previewText: [
        '將登記收款：',
        `項目：${resolved.code} ${resolved.title}`,
        `期數：${chosen.label}`,
        `金額：${formatHkd(amount)}（尚欠 ${formatHkd(chosen.remaining)}）`,
        `日期：${paidAt}`,
        `方法：${method || '（無）'}`,
        `備註：${note || '（無）'}`,
        '',
        '回「確認」入帳，回「取消」作廢。',
      ].join('\n'),
    }
  },

  async execute(actor, payload) {
    try {
      const result = await recordPaymentForActor(actor, {
        projectId: String(payload.projectId || ''),
        receivableId: String(payload.receivableId || ''),
        amount: Number(payload.amount),
        paidAt: String(payload.paidAt || ''),
        method: payload.method == null ? null : String(payload.method),
        note: payload.note == null ? null : String(payload.note),
      })
      return {
        ok: true,
        replyText: [
          `已登記收款 ${formatHkd(result.amount)}`,
          `項目 ${String(payload.projectCode || '')} · ${result.receivable.label}`,
          `累計已付 ${formatHkd(result.nextPaid)}（${result.nextStatus}）`,
        ].join('\n'),
      }
    } catch (err) {
      return {
        ok: false,
        replyText: err instanceof Error ? err.message : '登記收款失敗',
      }
    }
  },
}
