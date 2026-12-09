import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { deleteContact, updateContact } from '@/app/actions/contacts'
import ContactForm from '@/components/ContactForm'
import {
  companyNameKey,
  displayCompanyName,
  loadContactArStatement,
} from '@/lib/customer-ar'
import { formatHkd } from '@/lib/money'

export const dynamic = 'force-dynamic'

export default async function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageContacts')) redirect('/')

  const { id } = await params
  const contact = await prisma.customer.findUnique({
    where: { id },
    include: {
      quotes: { orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, number: true, title: true } },
    },
  })
  if (!contact) notFound()

  const canViewAr = can(session, 'viewFinance')
  const ar = canViewAr ? await loadContactArStatement(id) : null
  const companyDisplay = displayCompanyName(contact.companyName)

  async function save(formData: FormData) {
    'use server'
    await updateContact(id, formData)
  }

  async function remove() {
    'use server'
    await deleteContact(id)
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">{contact.name}</h1>
          <p className="mt-1 text-sm text-zinc-500">{contact.companyName || '個人聯絡人'}</p>
        </div>
        <Link href="/contacts" className="text-sm font-medium text-zinc-600">
          列表
        </Link>
      </div>

      <ContactForm
        action={save}
        submitLabel="儲存變更"
        initial={{
          name: contact.name,
          companyName: contact.companyName,
          title: contact.title,
          phone: contact.phone,
          email: contact.email,
          address: contact.address,
          taxId: contact.taxId,
          note: contact.note,
        }}
      />

      {ar ? (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
          <h2 className="text-sm font-semibold text-zinc-900">應收摘要</h2>
          <p className="mt-1 text-zinc-600">
            應收 {formatHkd(ar.billed)} · 已收 {formatHkd(ar.collected)} · 尚欠{' '}
            {formatHkd(ar.remaining)}
          </p>
          <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
            <Link href={`/finance/accounts/contact/${id}`} className="underline">
              財務詳情／分拆收款
            </Link>
            <Link
              href={`/finance/accounts/contact/${id}/statement/print`}
              className="underline"
            >
              對帳單 PDF
            </Link>
            {companyDisplay ? (
              <Link
                href={`/finance/accounts/company/${companyNameKey(companyDisplay)}`}
                className="underline"
              >
                同公司名稱彙總
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      {contact.quotes.length > 0 ? (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-zinc-900">相關報價</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {contact.quotes.map((q) => (
              <li key={q.id}>
                <Link href={`/quotes/${q.id}`} className="font-medium text-zinc-800 underline">
                  {q.number} · {q.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form action={remove}>
        <button type="submit" className="text-sm font-semibold text-red-600">
          刪除此聯絡人
        </button>
      </form>
    </div>
  )
}
