'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useTransition } from 'react'
import type { SessionUser } from '@/lib/auth'
import { moduleForNavHref, type ModuleId } from '@/lib/modules/catalog'
import { ROLE_LABELS, navLinksFor } from '@/lib/roles'
import BrandMark from '@/components/BrandMark'

function linkLocked(
  href: string,
  activeModules: ModuleId[] | 'all' | undefined
) {
  if (!activeModules || activeModules === 'all') return false
  const mod = moduleForNavHref(href)
  if (!mod) return false
  return !activeModules.includes(mod)
}

export default function AppNav({
  user,
  activeModules = 'all',
}: {
  user: SessionUser | null
  activeModules?: ModuleId[] | 'all'
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [loggingOut, startLogout] = useTransition()
  const isPrintView = pathname.includes('/print')
  const isSuper = pathname === '/super' || pathname.startsWith('/super/')
  // Role-only filter; module lock shown as badge (show+lock).
  const links = navLinksFor(user)

  if (isSuper) return null

  if (isPrintView) return null
  // Mobile bottom bar: keep core ops links the user can see (max 5).
  const preferredPrimary = ['/', '/quotes', '/projects', '/finance', '/entities']
  const primary = preferredPrimary
    .map((href) => links.find((l) => l.href === href))
    .filter((l): l is (typeof links)[number] => Boolean(l))
    .slice(0, 5)
  const secondary = links.filter((l) => !primary.includes(l))

  function logout() {
    startLogout(async () => {
      try {
        await fetch('/api/auth/logout', { method: 'POST' })
      } finally {
        router.replace('/login')
        router.refresh()
      }
    })
  }

  function labelFor(link: (typeof links)[number]) {
    const locked = linkLocked(link.href, activeModules)
    return locked ? `${link.label}·鎖` : link.label
  }

  return (
    <>
      <header className="app-chrome sticky top-0 z-40 border-b border-zinc-200/80 bg-[color:var(--area-nav-bg)]/95 backdrop-blur supports-[backdrop-filter]:bg-[color:var(--area-nav-bg)]/85">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
          <BrandMark href="/" size={28} />
          <nav className="hidden items-center gap-0.5 md:flex">
            {links.map((link) => {
              const active =
                link.href === '/'
                  ? pathname === '/'
                  : pathname === link.href || pathname.startsWith(`${link.href}/`)
              const locked = linkLocked(link.href, activeModules)
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  title={locked ? '板塊未開通（可查看說明）' : undefined}
                  className={`rounded-lg px-2.5 py-1.5 text-sm ${
                    active
                      ? 'bg-zinc-900 text-white'
                      : locked
                        ? 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700'
                        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
                >
                  {labelFor(link)}
                </Link>
              )
            })}
          </nav>
          <div className="flex min-w-0 items-center gap-2 text-right text-xs text-zinc-500 sm:text-sm">
            {user ? (
              <>
                <div className="min-w-0 truncate">
                  <span className="font-medium text-zinc-800">{user.name}</span>
                  <span className="mx-1 text-zinc-300">·</span>
                  <span>{ROLE_LABELS[user.role] || user.role}</span>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  disabled={loggingOut}
                  className="shrink-0 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 sm:text-sm"
                >
                  {loggingOut ? '…' : '登出'}
                </button>
              </>
            ) : (
              <Link href="/login" className="font-medium text-zinc-900">
                登入
              </Link>
            )}
          </div>
        </div>
        {secondary.length > 0 && user ? (
          <div className="border-t border-zinc-100 px-3 py-1.5 md:hidden">
            <div className="mx-auto flex max-w-3xl gap-1 overflow-x-auto pb-0.5">
              {secondary.map((link) => {
                const active = pathname === link.href || pathname.startsWith(`${link.href}/`)
                const locked = linkLocked(link.href, activeModules)
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    title={locked ? '板塊未開通（可查看說明）' : undefined}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                      active
                        ? 'bg-zinc-900 text-white'
                        : locked
                          ? 'bg-zinc-50 text-zinc-400'
                          : 'bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    {labelFor(link)}
                  </Link>
                )
              })}
            </div>
          </div>
        ) : null}
      </header>

      {user ? (
        <nav className="app-chrome fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200/80 bg-[color:var(--area-nav-bg)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          <div
            className="mx-auto grid max-w-3xl"
            style={{ gridTemplateColumns: `repeat(${Math.max(primary.length, 1)}, minmax(0, 1fr))` }}
          >
            {primary.map((link) => {
              const active =
                link.href === '/'
                  ? pathname === '/'
                  : pathname === link.href || pathname.startsWith(`${link.href}/`)
              const locked = linkLocked(link.href, activeModules)
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  title={locked ? '板塊未開通（可查看說明）' : undefined}
                  className={`flex flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium ${
                    active ? 'text-zinc-900' : locked ? 'text-zinc-300' : 'text-zinc-400'
                  }`}
                >
                  <span
                    className={`h-1 w-6 rounded-full ${active ? 'bg-zinc-900' : 'bg-transparent'}`}
                  />
                  {labelFor(link)}
                </Link>
              )
            })}
          </div>
        </nav>
      ) : null}
    </>
  )
}
