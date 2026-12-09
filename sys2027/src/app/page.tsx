import Link from 'next/link'
import Image from 'next/image'
import { getSession } from '@/lib/auth'
import { getActiveModuleIds, moduleLabel } from '@/lib/modules'
import type { ModuleId } from '@/lib/modules/catalog'
import { isModuleId } from '@/lib/modules/catalog'
import { can, canAccessSettings } from '@/lib/roles'

function shortcutModule(href: string): ModuleId | null {
  if (href.startsWith('/finance')) return 'finance'
  if (
    href.startsWith('/quotes') ||
    href.startsWith('/contacts') ||
    href.startsWith('/projects') ||
    href.startsWith('/schedule')
  ) {
    return 'quotes-ops'
  }
  return null
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ module?: string; id?: string }>
}) {
  let session = null
  try {
    session = await getSession()
  } catch {
    session = null
  }

  const params = await searchParams
  const disabledModuleId =
    params.module === 'disabled' && params.id && isModuleId(params.id) ? params.id : null

  const activeModules = await getActiveModuleIds()

  // Role filter only; unpaid modules stay visible (locked).
  const shortcuts = [
    { href: '/quotes/new', label: '新增報價', show: can(session, 'manageQuotes') },
    { href: '/quotes', label: '報價列表', show: can(session, 'manageQuotes') },
    { href: '/contacts', label: '聯絡人', show: can(session, 'manageContacts') },
    { href: '/projects', label: '項目', show: can(session, 'viewProjects') },
    { href: '/schedule', label: '工作排程總覽', show: can(session, 'viewProjects') },
    { href: '/finance', label: '財務', show: can(session, 'viewFinance') },
    { href: '/settings', label: '設定', show: canAccessSettings(session) },
  ]
    .filter((item) => item.show)
    .map((item) => {
      const mod = shortcutModule(item.href)
      const locked = Boolean(mod && !activeModules.has(mod))
      return { ...item, locked, moduleId: mod }
    })

  const primaryCta = !session
    ? { href: '/login', label: '登入開始' }
    : can(session, 'manageQuotes')
      ? { href: '/quotes/new', label: '新增報價' }
      : can(session, 'viewProjects')
        ? { href: '/projects', label: '前往項目' }
        : can(session, 'viewFinance')
          ? { href: '/finance', label: '前往財務' }
          : { href: '/settings', label: '前往設定' }

  return (
    <div className="space-y-6">
      {disabledModuleId ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          「{moduleLabel(disabledModuleId)}」板塊尚未開通或已到期。請聯絡供應商開通後再使用。
        </div>
      ) : null}

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-3">
          <Image
            src="/brand/deco-sys-logo.jpg"
            alt="deco sys"
            width={48}
            height={48}
            className="rounded-full object-cover"
            priority
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">deco sys</p>
            <h1 className="mt-0.5 text-2xl font-semibold text-zinc-900">工程作業系統</h1>
          </div>
        </div>
        <p className="mt-3 text-sm leading-6 text-zinc-600">
          手機優先：報價、項目、排程、財務與設定（公司／用戶／WhatsApp）。
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href={primaryCta.href}
            className="inline-flex rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white"
          >
            {primaryCta.label}
          </Link>
        </div>
      </section>

      {session ? (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shortcuts.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              title={item.locked ? '板塊未開通（可查看說明）' : undefined}
              className={`rounded-2xl border px-4 py-4 text-sm font-semibold shadow-sm active:bg-zinc-50 ${
                item.locked
                  ? 'border-amber-200 bg-amber-50/80 text-zinc-600'
                  : 'border-zinc-200 bg-white text-zinc-900'
              }`}
            >
              {item.label}
              {item.locked ? (
                <span className="mt-1 block text-[11px] font-medium text-amber-800/90">
                  未開通
                </span>
              ) : null}
            </Link>
          ))}
        </section>
      ) : null}
    </div>
  )
}
