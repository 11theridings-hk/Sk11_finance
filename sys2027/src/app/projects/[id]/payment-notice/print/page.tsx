import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { canViewProjectReceivables } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { buildPaymentNoticeDocument } from '@/lib/payment-notice'
import {
  DEFAULT_PAYMENT_NOTICE_WORKING_DAYS,
  resolvePaymentNoticeTerms,
  resolvePaymentNoticeWorkingDays,
} from '@/lib/payment-notice-defaults'
import PaymentNoticeLive from '@/components/PaymentNoticeLive'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function PaymentNoticePrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')

  const { id } = await params

  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      customer: { select: { name: true, companyName: true } },
      receivables: { orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] },
    },
  })
  if (!project) notFound()
  if (!canViewProjectReceivables(session, project.ownerId)) redirect(`/projects/${project.id}`)

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })

  const workingDays = resolvePaymentNoticeWorkingDays(
    null,
    company?.paymentNoticeWorkingDays
  )
  const termsTemplate = resolvePaymentNoticeTerms(
    null,
    company?.defaultPaymentNoticeTerms
  )

  const data = buildPaymentNoticeDocument({
    project: { id: project.id, code: project.code, title: project.title },
    customer: project.customer,
    company,
    receivables: project.receivables,
    workingDays,
    terms: termsTemplate,
  })

  return (
    <div className="space-y-4">
      <PrintTitle title={`付款通知 · ${project.code}`} />
      <div className="no-print">
        <Link
          href={`/projects/${project.id}`}
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回項目
        </Link>
      </div>

      <PaymentNoticeLive
        initial={{
          project: data.project,
          customer: data.customer,
          company: data.company,
          overdue: data.overdue,
          upcoming: data.upcoming,
          overdueTotal: data.overdueTotal,
          upcomingTotal: data.upcomingTotal,
          grandRemaining: data.grandRemaining,
          issuedAtIso: data.issuedAt.toISOString(),
          workingDays: data.workingDays || DEFAULT_PAYMENT_NOTICE_WORKING_DAYS,
          termsTemplate,
        }}
      />
    </div>
  )
}
