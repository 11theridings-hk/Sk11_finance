import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { listStaffOptions } from '@/lib/staff'
import { createQuote } from '@/app/actions/quotes'
import QuoteForm from '@/components/QuoteForm'

export const dynamic = 'force-dynamic'

export default async function NewQuotePage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageQuotes')) redirect('/')

  const { isModuleActive } = await import('@/lib/modules')
  const [customers, company, staff, aiModuleActive] = await Promise.all([
    prisma.customer.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, phone: true, companyName: true },
    }),
    prisma.companyProfile.findUnique({ where: { id: 'default' } }),
    listStaffOptions(),
    isModuleActive('ai'),
  ])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">新增報價</h1>
          <p className="mt-1 text-sm text-zinc-500">可指定本公司負責人；接受轉訂單時仍可更換。</p>
        </div>
        <Link href="/quotes" className="text-sm font-medium text-zinc-600 hover:text-zinc-900">
          返回列表
        </Link>
      </div>
      <QuoteForm
        action={createQuote}
        submitLabel="建立報價"
        customers={customers}
        staff={staff}
        defaultOwnerId={session.userId}
        defaultTerms={company?.defaultTerms}
        defaultPaymentMethod={company?.bankInfo}
        aiModuleActive={aiModuleActive}
      />
    </div>
  )
}
