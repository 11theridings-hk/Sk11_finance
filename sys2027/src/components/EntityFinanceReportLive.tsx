'use client'

import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import PrintButton from '@/components/PrintButton'
import EntityFinanceReportDocument from '@/components/EntityFinanceReportDocument'
import type { EntityFinanceReport } from '@/lib/entities'

export default function EntityFinanceReportLive({
  data,
}: {
  data: EntityFinanceReport
}) {
  const fileName = `entity-${data.entity.code || data.entity.name}-finance-${data.periodLabel}`

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap gap-2">
        <QuoteDomPdfButton
          quoteNumber={fileName}
          shellId="entity-finance-report-shell"
          missingLabel="找不到實體財務報表內容"
        />
        <PrintButton />
      </div>
      <EntityFinanceReportDocument data={data} />
    </div>
  )
}
