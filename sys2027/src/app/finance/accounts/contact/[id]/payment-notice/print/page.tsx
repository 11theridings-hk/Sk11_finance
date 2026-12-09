import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { loadContactArStatement } from '@/lib/customer-ar'
import { loadContactNoticeReceivables } from '@/lib/customer-reconciliation'
import { buildCustomerPaymentNoticeDocument } from '@/lib/customer-payment-notice'
import {
  resolvePaymentNoticeTerms,
  resolvePaymentNoticeWorkingDays,
} from '@/lib/payment-notice-defaults'
import CustomerPaymentNoticeLive from '@/components/CustomerPaymentNoticeLive'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function ContactPaymentNoticePrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewFinance')) redirect('/finance')

  const { id } = await params
  const statement = await loadContactArStatement(id)
  if (!statement) notFound()

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  const receivables = await loadContactNoticeReceivables(id)
  const workingDays = resolvePaymentNoticeWorkingDays(null, company?.paymentNoticeWorkingDays)
  const termsTemplate = resolvePaymentNoticeTerms(null, company?.defaultPaymentNoticeTerms)

  const data = buildCustomerPaymentNoticeDocument({
    scope: 'contact',
    title: statement.title,
    subtitle: statement.subtitle,
    contacts: statement.contacts,
    company,
    receivables,
  })

  return (
    <div className="space-y-4">
      <PrintTitle title={`付款通知 · ${statement.title}`} />
      <div className="no-print">
        <Link
          href={`/finance/accounts/contact/${id}`}
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回
        </Link>
      </div>
      <CustomerPaymentNoticeLive
        initial={{
          scope: data.scope,
          title: data.title,
          subtitle: data.subtitle,
          contacts: data.contacts,
          company: data.company,
          overdue: data.overdue,
          upcoming: data.upcoming,
          overdueTotal: data.overdueTotal,
          upcomingTotal: data.upcomingTotal,
          grandRemaining: data.grandRemaining,
          issuedAtIso: data.issuedAt.toISOString(),
          workingDays,
          termsTemplate,
          fileName: `payment-notice-contact-${statement.contacts[0]?.name || id}`,
        }}
      />
    </div>
  )
}
