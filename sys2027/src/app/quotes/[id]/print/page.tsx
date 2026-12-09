import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { loadQuoteDocument } from '@/lib/load-quote-document'
import QuotePrintDocument from '@/components/QuotePrintDocument'
import PrintButton from '@/components/PrintButton'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import AutoDownloadPdf from '@/components/AutoDownloadPdf'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function QuotePrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ embed?: string; autodownload?: string; autoprint?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')

  const { id } = await params
  const sp = await searchParams
  const embed = sp.embed === '1'
  const autodownload = sp.autodownload === '1' || sp.autoprint === '1'

  const data = await loadQuoteDocument(id)
  if (!data) notFound()

  const printTitle =
    [data.company?.companyName?.trim(), data.quote.number, data.quote.title?.trim()]
      .filter(Boolean)
      .join(' · ') || data.quote.number

  if (embed) {
    return (
      <div style={{ margin: 0, padding: 0, background: '#ffffff' }}>
        <PrintTitle title={printTitle} />
        <QuotePrintDocument data={data} />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PrintTitle title={printTitle} />
      <AutoDownloadPdf enabled={autodownload} quoteNumber={data.quote.number} />
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={`/quotes/${id}`} className="text-sm font-medium text-zinc-600">
          ← 返回報價
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <QuoteDomPdfButton quoteNumber={data.quote.number} />
          <PrintButton />
        </div>
      </div>
      <p className="no-print text-[11px] text-zinc-500">
        預覽以 A4 闊度顯示，手機可左右滑動；「下載 PDF」會強制 A4 排版。若用瀏覽器列印，請取消勾選「頁首與頁尾」。
      </p>
      <div className="overflow-x-auto pb-2 [-webkit-overflow-scrolling:touch]">
        <QuotePrintDocument data={data} />
      </div>
    </div>
  )
}
