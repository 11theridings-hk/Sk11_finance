import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { buildProjectFinanceReport } from '@/lib/project-finance-report'
import ProjectFinanceReportLive from '@/components/ProjectFinanceReportLive'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function ProjectFinanceReportPrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewFinance')) redirect('/')

  const { id } = await params
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      customer: { select: { name: true, companyName: true } },
      order: {
        include: {
          quote: {
            select: {
              number: true,
              lines: { orderBy: { sortOrder: 'asc' } },
            },
          },
        },
      },
      changeOrders: {
        where: { status: 'CONFIRMED' },
        orderBy: { createdAt: 'asc' },
      },
      receivables: {
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
        include: {
          payments: { where: { voidedAt: null }, orderBy: { paidAt: 'asc' } },
        },
      },
      ledgerEntries: { where: { voidedAt: null }, orderBy: { date: 'asc' } },
    },
  })
  if (!project) notFound()

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })

  const data = buildProjectFinanceReport({
    project: {
      id: project.id,
      code: project.code,
      title: project.title,
      status: project.status,
    },
    customer: project.customer,
    company,
    quoteNumber: project.order?.quote?.number || null,
    quoteLines: (project.order?.quote?.lines || []).map((l) => ({
      id: l.id,
      description: l.description,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      amount: l.amount,
    })),
    changeOrders: project.changeOrders.map((c) => ({
      id: c.id,
      number: c.number,
      title: c.title,
      type: c.type,
      status: c.status,
      amountDelta: c.amountDelta,
    })),
    receivables: project.receivables.map((r) => ({
      id: r.id,
      label: r.label,
      status: r.status,
      amount: r.amount,
      paidAmount: r.paidAmount,
      dueDate: r.dueDate,
      payments: r.payments,
    })),
    ledgerEntries: project.ledgerEntries.map((e) => ({
      id: e.id,
      type: e.type,
      date: e.date,
      amount: e.amount,
      category: e.category,
      note: e.note,
      reducesReceivable: e.reducesReceivable,
      isPayable: e.isPayable,
      payablePaidAt: e.payablePaidAt,
    })),
  })

  return (
    <div className="space-y-4">
      <PrintTitle title={`財務報告 · ${project.code}`} />
      <div className="no-print">
        <Link
          href={`/projects/${project.id}?tab=overview`}
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回項目
        </Link>
      </div>
      <ProjectFinanceReportLive data={data} />
    </div>
  )
}
