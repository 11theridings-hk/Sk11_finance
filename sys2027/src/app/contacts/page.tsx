import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageContacts')) redirect('/')

  const { q } = await searchParams
  const query = (q || '').trim()

  const contacts = await prisma.customer.findMany({
    where: query
      ? {
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { companyName: { contains: query, mode: 'insensitive' } },
            { phone: { contains: query } },
            { email: { contains: query, mode: 'insensitive' } },
          ],
        }
      : undefined,
    orderBy: [{ companyName: 'asc' }, { name: 'asc' }],
    take: 100,
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">聯絡人</h1>
          <p className="mt-1 text-sm text-zinc-500">公司資料可直接套用至報價文件。</p>
        </div>
        <Link
          href="/contacts/new"
          className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          新增
        </Link>
      </div>

      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={query}
          placeholder="搜尋姓名／公司／電話"
          className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-zinc-900"
        />
        <button type="submit" className="rounded-xl bg-zinc-100 px-4 py-2.5 text-sm font-semibold">
          搜尋
        </button>
      </form>

      {contacts.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 bg-white p-6 text-center text-sm text-zinc-500">
          尚無聯絡人
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          {contacts.map((c) => (
            <li key={c.id}>
              <Link href={`/contacts/${c.id}`} className="block px-4 py-3 hover:bg-zinc-50">
                <div className="font-medium text-zinc-900">
                  {c.companyName ? `${c.companyName} · ` : ''}
                  {c.name}
                </div>
                <div className="mt-0.5 text-xs text-zinc-500">
                  {[c.title, c.phone, c.email].filter(Boolean).join(' · ') || '無聯絡資料'}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
