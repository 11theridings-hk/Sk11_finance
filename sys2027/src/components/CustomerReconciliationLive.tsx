'use client'

import { useRouter } from 'next/navigation'
import CustomerReconciliationDocument from '@/components/CustomerReconciliationDocument'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import PrintButton from '@/components/PrintButton'
import type { CustomerReconciliation } from '@/lib/customer-reconciliation'
import { rangeInputValue } from '@/lib/customer-reconciliation'

export default function CustomerReconciliationLive({
  data,
  company,
  issuedAtLabel,
  fileName,
  basePath,
}: {
  data: CustomerReconciliation
  company: {
    companyName: string
    address: string | null
    phone: string | null
    email: string | null
  } | null
  issuedAtLabel: string
  fileName: string
  basePath: string
}) {
  const router = useRouter()

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <form
          className="flex flex-wrap items-end gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            const from = String(fd.get('from') || '')
            const to = String(fd.get('to') || '')
            const q = new URLSearchParams()
            if (from) q.set('from', from)
            if (to) q.set('to', to)
            const qs = q.toString()
            router.push(qs ? `${basePath}?${qs}` : basePath)
          }}
        >
          <label>
            <span className="mb-1 block text-xs text-zinc-500">由</span>
            <input
              type="date"
              name="from"
              defaultValue={rangeInputValue(data.from)}
              className="rounded-xl border border-zinc-200 px-3 py-2"
            />
          </label>
          <label>
            <span className="mb-1 block text-xs text-zinc-500">至</span>
            <input
              type="date"
              name="to"
              defaultValue={rangeInputValue(data.to)}
              className="rounded-xl border border-zinc-200 px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="rounded-xl bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-800"
          >
            更新期間
          </button>
        </form>
        <div className="flex flex-wrap gap-2">
          <QuoteDomPdfButton
            quoteNumber={fileName}
            shellId="customer-reconciliation-shell"
            missingLabel="找不到對帳清單內容"
          />
          <PrintButton />
        </div>
      </div>
      <CustomerReconciliationDocument
        data={data}
        company={company}
        issuedAtLabel={issuedAtLabel}
      />
    </div>
  )
}
