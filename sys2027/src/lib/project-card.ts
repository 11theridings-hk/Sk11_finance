import { formatHkDate } from '@/lib/working-days'

/** Schedule kind used as the project card primary date (Set／進場搭建). */
export const PROJECT_CARD_SETUP_KIND = 'SET'

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Date for project cards:
 * 1) earliest Set／進場搭建 schedule startsAt
 * 2) project startDate
 * 3) project createdAt
 */
export function resolveProjectCardDate(opts: {
  setupStartsAt?: Date | string | null
  startDate?: Date | string | null
  createdAt?: Date | string | null
}): Date | null {
  return (
    asDate(opts.setupStartsAt) || asDate(opts.startDate) || asDate(opts.createdAt) || null
  )
}

/** Earliest SET schedule start among items (or null). */
export function earliestSetupStartsAt(
  items: Array<{ kind: string; startsAt: Date | string }> | null | undefined
) {
  if (!items?.length) return null
  let best: Date | null = null
  for (const item of items) {
    if (item.kind !== PROJECT_CARD_SETUP_KIND) continue
    const d = item.startsAt instanceof Date ? item.startsAt : new Date(item.startsAt)
    if (Number.isNaN(d.getTime())) continue
    if (!best || d.getTime() < best.getTime()) best = d
  }
  return best
}

/** Headline: 日期／報價標題 */
export function projectCardHeadline(
  title: string,
  date: Date | string | null | undefined
) {
  const dateLabel = formatHkDate(date)
  return dateLabel !== '—' ? `${dateLabel}／${title}` : title
}

/** Fine print line: 公司名 · 聯絡人 */
export function projectCardPartyLine(
  companyName?: string | null,
  customerName?: string | null
) {
  const parts = [companyName, customerName].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/** Fine print line: 項目編號 · 負責人 */
export function projectCardRefLine(code: string, ownerName?: string | null) {
  return [code, ownerName ? `負責人 ${ownerName}` : null].filter(Boolean).join(' · ')
}
