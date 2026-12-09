import { appPath } from '@/lib/app-url'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'

export type PullPdfLink = { label: string; path: string }

/** Link-first WhatsApp reply: jump to the page that can download/print PDF fastest. */
export function buildPullPdfReply(opts: {
  title: string
  actorName?: string | null
  links: PullPdfLink[]
  summaryLines?: string[]
  footer?: string[]
}) {
  const lines = [
    opts.title,
    opts.actorName ? `用戶：${opts.actorName}` : null,
    '',
    '請開啟以下頁面下載／列印 PDF：',
    ...opts.links.map((l) => `· ${l.label}：${appPath(l.path)}`),
  ].filter((x): x is string => Boolean(x))

  if (opts.summaryLines?.length) {
    lines.push('', '—— 摘要 ——', ...opts.summaryLines)
  }
  if (opts.footer?.length) {
    lines.push('', ...opts.footer)
  }

  return truncateWhatsAppText(lines.join('\n'))
}
