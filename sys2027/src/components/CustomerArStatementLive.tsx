'use client'

import CustomerArStatementDocument from '@/components/CustomerArStatementDocument'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import PrintButton from '@/components/PrintButton'
import type { CustomerArStatement } from '@/lib/customer-ar'

export default function CustomerArStatementLive({
  data,
  issuedAtLabel,
  company,
  fileName,
}: {
  data: CustomerArStatement
  issuedAtLabel: string
  company: {
    companyName: string
    address: string | null
    phone: string | null
    email: string | null
  } | null
  fileName: string
}) {
  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap gap-2">
        <QuoteDomPdfButton
          quoteNumber={fileName}
          shellId="customer-ar-statement-shell"
          missingLabel="找不到對帳單內容"
        />
        <PrintButton />
      </div>
      <CustomerArStatementDocument data={data} issuedAtLabel={issuedAtLabel} company={company} />
    </div>
  )
}
