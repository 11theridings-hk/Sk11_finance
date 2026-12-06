'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { createTranslator, type Locale } from '@/lib/i18n'
import type { CategoryNodeRole } from '@/lib/categoryNodeRole'

export type EntityListItem = {
  id: string
  name: string
  nodeRole: CategoryNodeRole
  pathLabel: string
}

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

const SECTION_ROLES: CategoryNodeRole[] = [
  'COMPANY',
  'PERSON',
  'PROPERTY',
  'EQUIPMENT',
  'VEHICLE',
  'YACHT',
]

export default function EntitiesListClient({
  locale,
  entities,
}: {
  locale: Locale
  entities: EntityListItem[]
}) {
  const t = createTranslator(locale)
  const [keyword, setKeyword] = useState('')
  const normalizedKeyword = keyword.trim().toLowerCase()

  const filtered = useMemo(() => {
    if (!normalizedKeyword) return entities
    const translate = createTranslator(locale)
    return entities.filter((entity) => {
      const role = roleLabel(translate, entity.nodeRole)
      return [entity.name, entity.pathLabel, role]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedKeyword))
    })
  }, [entities, normalizedKeyword, locale])

  const sections = SECTION_ROLES.map((role) => ({
    role,
    items: filtered.filter((entity) => entity.nodeRole === role),
  })).filter((section) => section.items.length > 0)

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">{t('entitiesTitle')}</h1>
        <p className="mt-1 text-sm text-gray-500">{t('entityHub')}</p>
      </div>

      <details className="mb-5 rounded-3xl border border-gray-100 bg-white px-5 py-4">
        <summary className="cursor-pointer text-sm font-semibold text-gray-900">
          {t('entitySopToggle')}
        </summary>
        <div className="mt-4 space-y-4 border-t border-gray-100 pt-4 text-sm text-gray-600">
          <section>
            <h2 className="font-semibold text-gray-900">{t('entitySopRolesTitle')}</h2>
            <p className="mt-1 leading-relaxed">{t('entitySopRolesBody')}</p>
          </section>
          <section>
            <h2 className="font-semibold text-gray-900">{t('entitySopMergeTitle')}</h2>
            <p className="mt-1 leading-relaxed">{t('entitySopMergeBody')}</p>
          </section>
          <section>
            <h2 className="font-semibold text-gray-900">{t('entitySopLookupTitle')}</h2>
            <p className="mt-1 leading-relaxed">{t('entitySopLookupBody')}</p>
          </section>
          <section>
            <h2 className="font-semibold text-gray-900">{t('entitySopGovTitle')}</h2>
            <p className="mt-1 leading-relaxed">{t('entitySopGovBody')}</p>
          </section>
          <section>
            <h2 className="font-semibold text-gray-900">{t('entitySopContactTitle')}</h2>
            <p className="mt-1 leading-relaxed">{t('entitySopContactBody')}</p>
          </section>
        </div>
      </details>

      {entities.length === 0 ? (
        <div className="rounded-3xl border border-gray-100 bg-white px-6 py-10 text-center text-sm text-gray-500">
          {t('entitiesEmpty')}
        </div>
      ) : (
        <>
          <div className="mb-5">
            <input
              type="search"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={t('entitiesSearchPlaceholder')}
              className="w-full max-w-xl rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2"
            />
          </div>

          {sections.length === 0 ? (
            <div className="rounded-3xl border border-gray-100 bg-white px-6 py-10 text-center text-sm text-gray-500">
              {t('entitiesSearchNoResults')}
            </div>
          ) : (
            <div className="space-y-8">
              {sections.map((section) => (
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
                            <div className="mt-0.5 truncate text-xs text-gray-500">
                              {entity.pathLabel}
                            </div>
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
        </>
      )}
    </div>
  )
}
