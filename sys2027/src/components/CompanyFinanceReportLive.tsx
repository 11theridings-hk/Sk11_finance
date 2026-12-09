'use client'

import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import PrintButton from '@/components/PrintButton'
import CompanyFinanceReportDocument from '@/components/CompanyFinanceReportDocument'
import type { CompanyFinanceReport } from '@/lib/company-finance-report'

export default function CompanyFinanceReportLive({
  data,
}: {
  data: CompanyFinanceReport
}) {
  const fileName = `company-finance-${data.periodLabel}`

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap gap-2">
        <QuoteDomPdfButton
          quoteNumber={fileName}
          shellId="company-finance-report-shell"
          missingLabel="找不到財務報表內容"
        />
        <PrintButton />
      </div>
      <CompanyFinanceReportDocument data={data} />
    </div>
  )
}
