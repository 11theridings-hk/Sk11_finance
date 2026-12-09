import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { listActiveEntities } from '@/lib/entities'
import EntityCreateForm from '@/components/EntityCreateForm'
import CollapsibleCreatePanel from '@/components/CollapsibleCreatePanel'

export const dynamic = 'force-dynamic'

export default async function EntitiesPage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewEntities')) redirect('/')

  const canManage = can(session, 'manageEntities')
  let entities: Awaited<ReturnType<typeof listActiveEntities>> = []
  let dbError = ''
  try {
    entities = await listActiveEntities()
  } catch (e) {
    dbError = e instanceof Error ? e.message : 'database_unavailable'
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">實體</h1>
        <p className="mt-1 text-sm text-zinc-500">
          代管公司／品牌子帳本。將財務分類的第 1 層掛到實體後，可在此獨立查看收支與產生報表。
        </p>
      </div>

      {dbError ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          資料庫尚未就緒：{dbError}
        </div>
      ) : null}

      {canManage ? (
        <CollapsibleCreatePanel buttonLabel="＋ 新增實體">
          <EntityCreateForm />
        </CollapsibleCreatePanel>
      ) : null}

      {entities.length === 0 ? (
        <p className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-500">
          尚無實體。
          {canManage
            ? '請新增實體，再到「財務 → 分類設置」為收入／支出 L1 選擇實體。'
            : ''}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {entities.map((e) => (
            <li key={e.id}>
              <Link
                href={`/entities/${e.id}`}
                className="block rounded-2xl border border-zinc-200 bg-white px-4 py-4 shadow-sm active:bg-zinc-50"
              >
                <div className="font-semibold text-zinc-900">
                  {e.name}
                  {e.code ? (
                    <span className="ml-2 text-xs font-medium text-zinc-500">{e.code}</span>
                  ) : null}
                </div>
                <div className="mt-1 text-xs text-zinc-500">
                  {e.bindings.length === 0
                    ? '尚未掛鉤分類 L1'
                    : e.bindings
                        .map(
                          (b) =>
                            `${b.ledgerType === 'INCOME' ? '收入' : '支出'}：${b.l1Name}`
                        )
                        .join(' · ')}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {canManage ? (
        <p className="text-xs text-zinc-500">
          掛鉤分類：
          <Link href="/finance?tab=categories" className="ml-1 underline">
            財務 → 分類設置
          </Link>
        </p>
      ) : null}
    </div>
  )
}
