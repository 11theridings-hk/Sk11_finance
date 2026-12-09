import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { requireModule } from '@/lib/modules'
import { getEntityOrThrow } from '@/lib/entities'
import { hkParts } from '@/lib/schedule-hub'

export const dynamic = 'force-dynamic'

export default async function EntityFinanceReportFilterPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewEntities')) redirect('/')
  await requireModule('entities')

  const { id } = await params
  let entity
  try {
    entity = await getEntityOrThrow(id)
  } catch {
    notFound()
  }

  const now = hkParts(new Date())
  const years = Array.from({ length: 6 }, (_, i) => now.year - i)
  const printBase = `/entities/${id}/finance-report/print`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">實體財務報表</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {entity.name}
            {entity.code ? ` · ${entity.code}` : ''} — 僅彙總已掛鉤 L1 下的 Ledger。
          </p>
        </div>
        <Link
          href={`/entities/${id}`}
          className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-700"
        >
          ← 返回實體
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <form
          action={printBase}
          method="get"
          className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4"
        >
          <h2 className="text-sm font-semibold text-zinc-900">按月</h2>
          <input type="hidden" name="mode" value="month" />
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-zinc-500">年</span>
            <select
              name="year"
              defaultValue={now.year}
              className="w-full rounded-xl border border-zinc-200 px-3 py-2"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-zinc-500">月</span>
            <select
              name="month"
              defaultValue={now.month}
              className="w-full rounded-xl border border-zinc-200 px-3 py-2"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
          >
            產生報表
          </button>
        </form>

        <form
          action={printBase}
          method="get"
          className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4"
        >
          <h2 className="text-sm font-semibold text-zinc-900">按年</h2>
          <input type="hidden" name="mode" value="year" />
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-zinc-500">年</span>
            <select
              name="year"
              defaultValue={now.year}
              className="w-full rounded-xl border border-zinc-200 px-3 py-2"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
          >
            產生報表
          </button>
        </form>

        <form
          action={printBase}
          method="get"
          className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4"
        >
          <h2 className="text-sm font-semibold text-zinc-900">自訂期間</h2>
          <input type="hidden" name="mode" value="range" />
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-zinc-500">由</span>
            <input
              type="date"
              name="from"
              required
              className="w-full rounded-xl border border-zinc-200 px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-zinc-500">至</span>
            <input
              type="date"
              name="to"
              required
              className="w-full rounded-xl border border-zinc-200 px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
          >
            產生報表
          </button>
        </form>
      </div>
    </div>
  )
}
