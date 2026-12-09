import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import ScheduleItemPrintDocument from '@/components/ScheduleItemPrintDocument'
import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import AutoDownloadPdf from '@/components/AutoDownloadPdf'
import PrintButton from '@/components/PrintButton'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function ScheduleItemPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ itemId: string }>
  searchParams: Promise<{ autodownload?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewProjects')) redirect('/')

  const { itemId } = await params
  const sp = await searchParams

  const item = await prisma.scheduleItem.findUnique({
    where: { id: itemId },
    include: {
      project: { select: { id: true, code: true, title: true } },
      attachments: { orderBy: { createdAt: 'asc' } },
    },
  })
  if (!item) notFound()

  const fileName = [
    item.project?.code || 'work',
    item.title,
  ]
    .join('-')
    .slice(0, 80)

  const backHref = item.projectId ? `/projects/${item.projectId}` : '/schedule'

  return (
    <div className="space-y-4">
      <PrintTitle title={`工作單 · ${item.title}`} />
      <AutoDownloadPdf
        enabled={sp.autodownload === '1'}
        quoteNumber={fileName}
        shellId="schedule-item-print-shell"
      />
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link
          href={backHref}
          className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回項目
        </Link>
        <div className="flex flex-wrap gap-2">
          <QuoteDomPdfButton
            quoteNumber={fileName}
            shellId="schedule-item-print-shell"
            missingLabel="找不到工作單內容"
          />
          <PrintButton />
        </div>
      </div>
      <div className="overflow-x-auto pb-2 [-webkit-overflow-scrolling:touch]">
        <ScheduleItemPrintDocument
          item={{
            id: item.id,
            kind: item.kind,
            title: item.title,
            location: item.location,
            notes: item.notes,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
            completedAt: item.completedAt,
            project: item.project,
            attachments: item.attachments.map((a) => ({
              id: a.id,
              fileUrl: a.fileUrl,
              fileName: a.fileName,
              sourceName: a.sourceName,
              note: a.note,
            })),
          }}
        />
      </div>
    </div>
  )
}
