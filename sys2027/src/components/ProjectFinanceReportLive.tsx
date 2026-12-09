'use client'

import ProjectFinanceReportDocument from '@/components/ProjectFinanceReportDocument'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import PrintButton from '@/components/PrintButton'
import type { ProjectFinanceReport } from '@/lib/project-finance-report'

export default function ProjectFinanceReportLive({ data }: { data: ProjectFinanceReport }) {
  const fileName = `finance-report-${data.project.code}`

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap gap-2">
        <QuoteDomPdfButton
          quoteNumber={fileName}
          shellId="project-finance-report-shell"
          missingLabel="找不到財務報告內容"
        />
        <PrintButton />
      </div>
      <ProjectFinanceReportDocument data={data} />
    </div>
  )
}
