import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '../actions/auth'
import { getEntityCategories } from '../actions/category'
import { getCurrentLocale } from '@/lib/locale'
import { createTranslator } from '@/lib/i18n'

export const metadata = {
  title: 'Entities',
}

export const dynamic = 'force-dynamic'

export default async function EntitiesPage() {
  const session = await getSession()
  if (!session) {
    redirect('/login')
  }

  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  const entities = await getEntityCategories()

  const companies = entities.filter((e) => e.nodeRole === 'COMPANY')
  const properties = entities.filter((e) => e.nodeRole === 'PROPERTY')

  return (
    <div className="min-h-screen bg-[#F2F2F7] py-4">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">{t('entitiesTitle')}</h1>
        <p className="mt-1 text-sm text-gray-500">{t('entityHub')}</p>
      </div>

      {entities.length === 0 ? (
        <div className="rounded-3xl border border-gray-100 bg-white px-6 py-10 text-center text-sm text-gray-500">
          {t('entitiesEmpty')}
        </div>
      ) : (
        <div className="space-y-8">
          {companies.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-500">
                {t('nodeRoleCompany')}
              </h2>
              <ul className="space-y-2">
                {companies.map((entity) => (
                  <li key={entity.id}>
                    <Link
                      href={`/entities/${entity.id}`}
                      className="flex items-center justify-between rounded-2xl border border-gray-100 bg-white px-4 py-4 transition-colors hover:border-[#007AFF]/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-gray-900">{entity.name}</div>
                        <div className="mt-0.5 truncate text-xs text-gray-500">{entity.pathLabel}</div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-[#007AFF]/10 px-2 py-1 text-[10px] font-bold text-[#007AFF]">
                        {t('nodeRoleCompany')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {properties.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-500">
                {t('nodeRoleProperty')}
              </h2>
              <ul className="space-y-2">
                {properties.map((entity) => (
                  <li key={entity.id}>
                    <Link
                      href={`/entities/${entity.id}`}
                      className="flex items-center justify-between rounded-2xl border border-gray-100 bg-white px-4 py-4 transition-colors hover:border-emerald-400/50"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-gray-900">{entity.name}</div>
                        <div className="mt-0.5 truncate text-xs text-gray-500">{entity.pathLabel}</div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-700">
                        {t('nodeRoleProperty')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
