import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { companyNameKey, searchCustomerArTargets } from '@/lib/customer-ar'

export const dynamic = 'force-dynamic'

export default async function FinanceAccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewFinance')) redirect('/finance')

  const { q } = await searchParams
  const query = (q || '').trim()
  const { contacts, companies } = query
    ? await searchCustomerArTargets(query)
    : { contacts: [], companies: [] }

  return (
    <div className="space-y-4">
      <div>
        <Link href="/finance" className="text-sm font-medium text-zinc-600">
          ← 財務
        </Link>
        <h1 className="mt-2 text-xl font-semibold text-zinc-900">客戶應收查詢</h1>
        <p className="mt-1 text-sm text-zinc-500">
          按聯絡人或聯絡人資料內的「公司名稱」查整體應收／已收，並可開對帳單 PDF、整筆分拆收款。
        </p>
      </div>

      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={query}
          placeholder="搜尋聯絡人姓名／公司名稱／電話／電郵"
          className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-zinc-900"
        />
        <button type="submit" className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white">
          搜尋
        </button>
      </form>

      {!query ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 bg-white p-6 text-center text-sm text-zinc-500">
          輸入關鍵字開始查詢
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-zinc-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-zinc-900">公司名稱</h2>
            {companies.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">沒有相符公司名稱</p>
            ) : (
              <ul className="mt-2 divide-y divide-zinc-100 text-sm">
                {companies.map((name) => (
                  <li key={name} className="py-2">
                    <Link
                      href={`/finance/accounts/company/${companyNameKey(name)}`}
                      className="font-medium underline"
                    >
                      {name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-zinc-900">聯絡人</h2>
            {contacts.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">沒有相符聯絡人</p>
            ) : (
              <ul className="mt-2 divide-y divide-zinc-100 text-sm">
                {contacts.map((c) => (
                  <li key={c.id} className="py-2">
                    <Link
                      href={`/finance/accounts/contact/${c.id}`}
                      className="font-medium underline"
                    >
                      {c.companyName ? `${c.companyName} · ` : ''}
                      {c.name}
                    </Link>
                    <div className="text-xs text-zinc-500">
                      {[c.title, c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
