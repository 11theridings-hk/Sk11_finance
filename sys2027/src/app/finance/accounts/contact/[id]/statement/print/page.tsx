import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { loadContactArStatement } from '@/lib/customer-ar'
import { formatHkDate } from '@/lib/working-days'
import CustomerArStatementLive from '@/components/CustomerArStatementLive'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function ContactArStatementPrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewFinance')) redirect('/finance')

  const { id } = await params
  const data = await loadContactArStatement(id)
  if (!data) notFound()

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  const issuedAt = new Date()
  const fileName = `ar-contact-${data.contacts[0]?.name || id}`

  return (
    <div className="space-y-4">
      <PrintTitle title={`對帳單 · ${data.title}`} />
      <div className="no-print">
        <Link
          href={`/finance/accounts/contact/${id}`}
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回
        </Link>
      </div>
      <CustomerArStatementLive
        data={data}
        issuedAtLabel={formatHkDate(issuedAt)}
        company={
          company
            ? {
                companyName: company.companyName,
                address: company.address,
                phone: company.phone,
                email: company.email,
              }
            : null
        }
        fileName={fileName}
      />
    </div>
  )
}
