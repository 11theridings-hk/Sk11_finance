import Link from 'next/link'
import type { ReactNode } from 'react'
import { formatHkDate } from '@/lib/working-days'

export type ProjectListCardData = {
  id: string
  code: string
  title: string
  /** Prefer Set／進場 date, then startDate, then createdAt. */
  date: Date | string | null | undefined
  customerName?: string | null
  companyName?: string | null
  ownerName?: string | null
  href?: string
  trailing?: ReactNode
  metaExtra?: ReactNode
  className?: string
}

/** Shared project list/card: 日期／報價標題 + 公司名＋聯絡人 + 項目編號＋負責人 */
export default function ProjectListCard({
  id,
  code,
  title,
  date,
  customerName,
  companyName,
  ownerName,
  href,
  trailing,
  metaExtra,
  className = '',
}: ProjectListCardData) {
  const dateLabel = formatHkDate(date)
  const headline = dateLabel !== '—' ? `${dateLabel}／${title}` : title

  const party = [companyName, customerName].filter(Boolean).join(' · ') || null
  const refLine = [code, ownerName ? `負責人 ${ownerName}` : null]
    .filter(Boolean)
    .join(' · ')

  const body = (
    <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="font-medium text-zinc-900">{headline}</div>
        {party ? <div className="mt-0.5 text-xs text-zinc-500">{party}</div> : null}
        <div className="mt-0.5 text-xs text-zinc-500">{refLine}</div>
        {metaExtra}
      </div>
      {trailing ? <div className="shrink-0 text-right">{trailing}</div> : null}
    </div>
  )

  if (href) {
    return (
      <Link
        href={href}
        className={`block px-4 py-3 text-sm hover:bg-zinc-50 ${className}`.trim()}
      >
        {body}
      </Link>
    )
  }

  return (
    <div className={`px-4 py-3 text-sm ${className}`.trim()} data-project-id={id}>
      {body}
    </div>
  )
}
