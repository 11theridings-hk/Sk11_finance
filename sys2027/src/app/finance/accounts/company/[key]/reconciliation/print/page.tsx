import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { decodeCompanyNameKey } from '@/lib/customer-ar'
import { loadCompanyNameReconciliation } from '@/lib/customer-reconciliation'
import { formatHkDate } from '@/lib/working-days'
import CustomerReconciliationLive from '@/components/CustomerReconciliationLive'
import PrintTitle from '@/components/PrintTitle'

export const dynamic = 'force-dynamic'

export default async function CompanyReconciliationPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewFinance')) redirect('/finance')

  const { key } = await params
  const sp = await searchParams
  const data = await loadCompanyNameReconciliation(decodeCompanyNameKey(key), sp.from, sp.to)
  if (!data) notFound()

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  const issuedAt = new Date()

  return (
    <div className="space-y-4">
      <PrintTitle title={`歷史對帳 · ${data.title}`} />
      <div className="no-print">
        <Link
          href={`/finance/accounts/company/${key}`}
          className="inline-flex rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          ← 返回
        </Link>
      </div>
      <CustomerReconciliationLive
        data={data}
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
        issuedAtLabel={formatHkDate(issuedAt)}
        fileName={`recon-company-${data.companyName || key}`}
        basePath={`/finance/accounts/company/${key}/reconciliation/print`}
      />
    </div>
  )
}
