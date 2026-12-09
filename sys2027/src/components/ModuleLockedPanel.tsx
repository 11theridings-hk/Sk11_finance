import Link from 'next/link'
import { moduleLabel, type ModuleId } from '@/lib/modules/catalog'

/** Shown when the viewer has role access but the company module is not entitled. */
export default function ModuleLockedPanel({
  moduleId,
  blurb,
}: {
  moduleId: ModuleId
  blurb?: string
}) {
  const label = moduleLabel(moduleId)
  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/90 p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-amber-800/80">
        未開通板塊
      </p>
      <h1 className="mt-1 text-xl font-semibold text-zinc-900">{label}</h1>
      <p className="mt-2 text-sm leading-6 text-zinc-700">
        {blurb ||
          `「${label}」已在系統內提供，但貴公司尚未開通或授權已到期。畫面可瀏覽以便了解功能；寫入／連線等操作已鎖定。`}
      </p>
      <p className="mt-3 text-sm text-zinc-600">
        請聯絡供應商開通此板塊後即可使用。
      </p>
      <div className="mt-5">
        <Link
          href="/"
          className="inline-flex rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          返回總覽
        </Link>
      </div>
    </section>
  )
}
