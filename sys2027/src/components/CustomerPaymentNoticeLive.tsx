'use client'

import { useMemo, useState } from 'react'
import CustomerPaymentNoticeDocumentView from '@/components/CustomerPaymentNoticeDocument'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import PrintButton from '@/components/PrintButton'
import { formatHkd } from '@/lib/money'
import { addWorkingDays, formatHkDate } from '@/lib/working-days'
import {
  fillPaymentNoticeTerms,
  resolvePaymentNoticeWorkingDays,
} from '@/lib/payment-notice-defaults'
import type {
  CustomerPaymentNoticeDocument,
  CustomerPaymentNoticeLine,
} from '@/lib/customer-payment-notice'

type Initial = {
  scope: 'contact' | 'company'
  title: string
  subtitle: string
  contacts: CustomerPaymentNoticeDocument['contacts']
  company: CustomerPaymentNoticeDocument['company']
  overdue: CustomerPaymentNoticeLine[]
  upcoming: CustomerPaymentNoticeLine[]
  overdueTotal: number
  upcomingTotal: number
  grandRemaining: number
  issuedAtIso: string
  workingDays: number
  termsTemplate: string
  fileName: string
}

export default function CustomerPaymentNoticeLive({ initial }: { initial: Initial }) {
  const [workingDays, setWorkingDays] = useState(initial.workingDays)
  const [termsTemplate, setTermsTemplate] = useState(initial.termsTemplate)

  const data: CustomerPaymentNoticeDocument = useMemo(() => {
    const issuedAt = new Date(initial.issuedAtIso)
    const n = resolvePaymentNoticeWorkingDays(workingDays, null)
    const payBy = addWorkingDays(issuedAt, n)
    return {
      scope: initial.scope,
      title: initial.title,
      subtitle: initial.subtitle,
      contacts: initial.contacts,
      issuedAt,
      issuedAtLabel: formatHkDate(issuedAt),
      workingDays: n,
      payBy,
      payByLabel: formatHkDate(payBy),
      terms: fillPaymentNoticeTerms(termsTemplate, n),
      company: initial.company,
      overdue: initial.overdue,
      upcoming: initial.upcoming,
      overdueTotal: initial.overdueTotal,
      upcomingTotal: initial.upcomingTotal,
      grandRemaining: initial.grandRemaining,
      formatHkd,
    }
  }, [initial, workingDays, termsTemplate])

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-2">
        <QuoteDomPdfButton
          quoteNumber={initial.fileName}
          shellId="customer-payment-notice-shell"
          missingLabel="找不到付款通知內容"
        />
        <PrintButton />
      </div>

      <section className="no-print space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="text-sm font-semibold text-zinc-900">通知設定（下載前可改）</h2>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-zinc-500">
            逾期款須於幾個工作日內支付
          </span>
          <input
            type="number"
            min={1}
            max={60}
            value={workingDays}
            onChange={(e) => setWorkingDays(Number(e.target.value) || 7)}
            className="w-28 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-zinc-500">條款細則</span>
          <textarea
            rows={8}
            value={termsTemplate}
            onChange={(e) => setTermsTemplate(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm"
          />
        </label>
      </section>

      <div className="overflow-x-auto pb-2 [-webkit-overflow-scrolling:touch]">
        <CustomerPaymentNoticeDocumentView data={data} />
      </div>
    </div>
  )
}
