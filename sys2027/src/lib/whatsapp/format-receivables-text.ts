import { formatHkd } from '@/lib/money'
import type { FinanceReceivableRow } from '@/lib/finance-receivables'
import { appPath } from '@/lib/app-url'
import { buildFinanceTabHref } from '@/lib/finance-tabs'

const MAX = 3800

export function formatReceivableLines(
  rows: FinanceReceivableRow[],
  opts: {
    title: string
    total: number
    emptyLabel: string
    limit?: number
    month?: string
    actorName?: string | null
  }
) {
  const limit = opts.limit ?? 12
  const financeHref = buildFinanceTabHref(
    'receivables',
    opts.month ? { month: opts.month } : undefined
  )
  const linkBlock = [
    '請開啟以下頁面（應收列表／可再開項目付款通知 PDF）：',
    `· 財務應收款：${appPath(financeHref)}`,
    `· 客戶應收查帳：${appPath('/finance/accounts')}`,
  ]

  if (!rows.length) {
    return truncateWhatsAppText(
      [
        `【${opts.title}】`,
        opts.actorName ? `用戶：${opts.actorName}` : null,
        opts.emptyLabel,
        '',
        ...linkBlock,
      ]
        .filter((x): x is string => Boolean(x))
        .join('\n')
    )
  }

  const shown = rows.slice(0, limit)
  const lines = [
    `【${opts.title}】共 ${rows.length} 筆 · 尚欠合計 ${formatHkd(opts.total)}`,
    opts.actorName ? `用戶：${opts.actorName}` : null,
    '',
    ...linkBlock,
    '',
    '—— 摘要 ——',
    ...shown.map((r, i) => {
      const notice = appPath(`/projects/${r.project.id}/payment-notice/print`)
      return `${i + 1}. ${r.project.code} ${r.project.title}\n   ${r.label} · ${r.dueDateLabel} · 尚欠 ${formatHkd(r.remaining)}\n   付款通知 PDF：${notice}`
    }),
  ].filter((x): x is string => Boolean(x))
  if (rows.length > limit) {
    lines.push('', `…其餘 ${rows.length - limit} 筆請到財務應收款頁查看。`)
  }
  return truncateWhatsAppText(lines.join('\n'))
}

export function truncateWhatsAppText(text: string, max = MAX) {
  if (text.length <= max) return text
  return `${text.slice(0, max - 20)}\n…（已截斷）`
}
