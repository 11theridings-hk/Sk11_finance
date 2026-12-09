import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { loadChangeOrderDocument } from '@/lib/load-change-order-document'
import ChangeOrderPrintDocument from '@/components/ChangeOrderPrintDocument'
import PrintButton from '@/components/PrintButton'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import AutoDownloadPdf from '@/components/AutoDownloadPdf'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function ChangeOrderPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; coId: string }>
  searchParams: Promise<{ autodownload?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewProjects')) redirect('/')

  const { id: projectId, coId } = await params
  const sp = await searchParams
  const autodownload = sp.autodownload === '1'

  const data = await loadChangeOrderDocument(projectId, coId)
  if (!data) notFound()

  const fileName = `${data.project.code}-${data.changeOrder.number}`
  const printTitle =
    [data.company?.companyName?.trim(), '後加減單', data.changeOrder.number, data.project.code]
      .filter(Boolean)
      .join(' · ') || fileName

  return (
    <div className="space-y-4">
      <PrintTitle title={printTitle} />
      <AutoDownloadPdf
        enabled={autodownload}
        quoteNumber={fileName}
        shellId="change-order-print-shell"
      />
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/projects/${projectId}`}
          className="text-sm font-medium text-zinc-600"
        >
          ← 返回項目
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <QuoteDomPdfButton
            quoteNumber={fileName}
            shellId="change-order-print-shell"
            missingLabel="找不到後加單內容"
          />
          <PrintButton />
        </div>
      </div>
      <p className="no-print text-[11px] text-zinc-500">
        此為工程變更確認書格式（與報價單不同）。預覽以 A4 闊度顯示，手機可左右滑動；下載 PDF
        會強制 A4 排版，直屏亦可正確產生。
      </p>
      <div className="no-print-scroll overflow-x-auto pb-2 [-webkit-overflow-scrolling:touch]">
        <ChangeOrderPrintDocument data={data} />
      </div>
    </div>
  )
}
