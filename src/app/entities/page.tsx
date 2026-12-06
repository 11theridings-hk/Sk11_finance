import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '../actions/auth'
import { getEntityCategories } from '../actions/category'
import { getCurrentLocale } from '@/lib/locale'
import { createTranslator } from '@/lib/i18n'
import type { CategoryNodeRole } from '@/lib/categoryNodeRole'

export const metadata = {
  title: 'Entities',
}

export const dynamic = 'force-dynamic'

function roleLabel(t: ReturnType<typeof createTranslator>, role: CategoryNodeRole) {
  if (role === 'COMPANY') return t('nodeRoleCompany')
  if (role === 'PERSON') return t('nodeRolePerson')
  if (role === 'PROPERTY') return t('nodeRoleProperty')
  if (role === 'EQUIPMENT') return t('nodeRoleEquipment')
  if (role === 'VEHICLE') return t('nodeRoleVehicle')
  if (role === 'YACHT') return t('nodeRoleYacht')
  return t('nodeRoleLedger')
}

function roleBadgeClass(role: CategoryNodeRole) {
  if (role === 'COMPANY') return 'bg-[#007AFF]/10 text-[#007AFF]'
  if (role === 'PERSON') return 'bg-violet-500/10 text-violet-700'
  if (role === 'PROPERTY') return 'bg-emerald-500/10 text-emerald-700'
  if (role === 'EQUIPMENT') return 'bg-stone-500/10 text-stone-700'
  if (role === 'VEHICLE') return 'bg-amber-500/10 text-amber-800'
  if (role === 'YACHT') return 'bg-sky-500/10 text-sky-700'
  return 'bg-gray-200 text-gray-600'
}

export default async function EntitiesPage() {
  const session = await getSession()
  if (!session) {
    redirect('/login')
  }

  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  const entities = await getEntityCategories()

  const sections: { role: CategoryNodeRole; items: typeof entities }[] = [
    { role: 'COMPANY', items: entities.filter((e) => e.nodeRole === 'COMPANY') },
    { role: 'PERSON', items: entities.filter((e) => e.nodeRole === 'PERSON') },
    { role: 'PROPERTY', items: entities.filter((e) => e.nodeRole === 'PROPERTY') },
    { role: 'EQUIPMENT', items: entities.filter((e) => e.nodeRole === 'EQUIPMENT') },
    { role: 'VEHICLE', items: entities.filter((e) => e.nodeRole === 'VEHICLE') },
    { role: 'YACHT', items: entities.filter((e) => e.nodeRole === 'YACHT') },
  ]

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
          {sections
            .filter((section) => section.items.length > 0)
            .map((section) => (
              <section key={section.role}>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-500">
                  {roleLabel(t, section.role)}
                </h2>
                <ul className="space-y-2">
                  {section.items.map((entity) => (
                    <li key={entity.id}>
                      <Link
                        href={`/entities/${entity.id}`}
                        className="flex items-center justify-between rounded-2xl border border-gray-100 bg-white px-4 py-4 transition-colors hover:border-[#007AFF]/40"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-gray-900">{entity.name}</div>
                          <div className="mt-0.5 truncate text-xs text-gray-500">{entity.pathLabel}</div>
                        </div>
                        <span
                          className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold ${roleBadgeClass(entity.nodeRole)}`}
                        >
                          {roleLabel(t, entity.nodeRole)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}
    </div>
  )
}
