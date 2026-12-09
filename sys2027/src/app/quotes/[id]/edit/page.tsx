import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { listStaffOptions } from '@/lib/staff'
import { toHkDateInputValue } from '@/lib/hk-date-input'
import { updateQuote } from '@/app/actions/quotes'
import QuoteForm from '@/components/QuoteForm'

export const dynamic = 'force-dynamic'

export default async function EditQuotePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageQuotes')) redirect('/')

  const { id } = await params
  const quote = await prisma.quote.findUnique({
    where: { id },
    include: {
      lines: { orderBy: { sortOrder: 'asc' } },
      installments: { orderBy: { sortOrder: 'asc' } },
      customer: true,
    },
  })
  if (!quote) notFound()
  if (quote.status !== 'DRAFT' && quote.status !== 'SENT') {
    redirect(`/quotes/${id}`)
  }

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

  async function save(formData: FormData) {
    'use server'
    await updateQuote(id, formData)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">編輯報價 {quote.number}</h1>
          <p className="mt-1 text-sm text-zinc-500">{quote.title}</p>
        </div>
        <Link href={`/quotes/${id}`} className="text-sm font-medium text-zinc-600">
          取消
        </Link>
      </div>
      <QuoteForm
        action={save}
        submitLabel="儲存變更"
        customers={customers}
        staff={staff}
        defaultOwnerId={quote.ownerId || quote.createdById}
        defaultTerms={company?.defaultTerms}
        defaultPaymentMethod={company?.bankInfo}
        aiModuleActive={aiModuleActive}
        initial={{
          title: quote.title,
          notes: quote.notes,
          terms: quote.terms,
          paymentMethod: quote.paymentMethod,
          workDate: toHkDateInputValue(quote.workDate),
          location: quote.location || '',
          customerId: quote.customerId,
          customerName: quote.customer?.name || '',
          customerPhone: quote.customer?.phone || '',
          customerCompany: quote.customer?.companyName || '',
          ownerId: quote.ownerId || quote.createdById,
          lines: quote.lines.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
          })),
          installments: quote.installments.map((item) => ({
            label: item.label,
            percent: item.percent,
            amount: item.amount,
          })),
        }}
      />
    </div>
  )
}
