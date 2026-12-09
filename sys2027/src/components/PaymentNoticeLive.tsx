'use client'

import { useMemo, useState } from 'react'
import PaymentNoticePrintDocument from '@/components/PaymentNoticePrintDocument'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import PrintButton from '@/components/PrintButton'
import { formatHkd } from '@/lib/money'
import { addWorkingDays, formatHkDate } from '@/lib/working-days'
import {
  fillPaymentNoticeTerms,
  resolvePaymentNoticeWorkingDays,
} from '@/lib/payment-notice-defaults'
import type { PaymentNoticeDocument } from '@/lib/payment-notice'
import type { PaymentNoticeLine } from '@/lib/payment-notice'

type Initial = {
  project: PaymentNoticeDocument['project']
  customer: PaymentNoticeDocument['customer']
  company: PaymentNoticeDocument['company']
  overdue: PaymentNoticeLine[]
  upcoming: PaymentNoticeLine[]
  overdueTotal: number
  upcomingTotal: number
  grandRemaining: number
  issuedAtIso: string
  workingDays: number
  termsTemplate: string
}

export default function PaymentNoticeLive({ initial }: { initial: Initial }) {
  const [workingDays, setWorkingDays] = useState(initial.workingDays)
  const [termsTemplate, setTermsTemplate] = useState(initial.termsTemplate)

  const data: PaymentNoticeDocument = useMemo(() => {
    const issuedAt = new Date(initial.issuedAtIso)
    const n = resolvePaymentNoticeWorkingDays(workingDays, null)
    const payBy = addWorkingDays(issuedAt, n)
    return {
      issuedAt,
      issuedAtLabel: formatHkDate(issuedAt),
      workingDays: n,
      payBy,
      payByLabel: formatHkDate(payBy),
      terms: fillPaymentNoticeTerms(termsTemplate, n),
      project: initial.project,
      customer: initial.customer,
      company: initial.company,
      overdue: initial.overdue,
      upcoming: initial.upcoming,
      overdueTotal: initial.overdueTotal,
      upcomingTotal: initial.upcomingTotal,
      grandRemaining: initial.grandRemaining,
      formatHkd,
    }
  }, [initial, workingDays, termsTemplate])

  const fileName = `payment-notice-${initial.project.code}`

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-2">
        <QuoteDomPdfButton
          quoteNumber={fileName}
          shellId="payment-notice-print-shell"
          missingLabel="找不到付款通知內容"
        />
        <PrintButton />
      </div>

      <section className="no-print space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="text-sm font-semibold text-zinc-900">通知設定（下載前可改）</h2>
        <p className="text-xs text-zinc-600">
          條款中的 <code className="rounded bg-white px-1">{'{{N}}'}</code> 會自動代入工作日數。修改即時反映於下方文件。
        </p>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-zinc-500">
            逾期款須於幾個工作日內支付（Pay within N working days）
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
          <span className="mb-1 block text-xs text-zinc-500">條款細則（中英對照）</span>
          <textarea
            rows={10}
            value={termsTemplate}
            onChange={(e) => setTermsTemplate(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm"
          />
        </label>
      </section>

      <div className="overflow-x-auto pb-2 [-webkit-overflow-scrolling:touch]">
        <PaymentNoticePrintDocument data={data} />
      </div>
    </div>
  )
}
