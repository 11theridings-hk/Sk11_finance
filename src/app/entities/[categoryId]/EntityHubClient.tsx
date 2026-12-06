'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createTranslator, type Locale } from '@/lib/i18n'
import type { CategoryNodeRole } from '@/lib/categoryNodeRole'

type ChildEntity = {
  id: string
  name: string
  nodeRole: CategoryNodeRole
}

type EntityPayload = {
  id: string
  name: string
  nodeRole: CategoryNodeRole
  pathLabel: string
  parent: { id: string; name: string; nodeRole: CategoryNodeRole } | null
  childEntities: ChildEntity[]
}

type HubTab = 'accounts' | 'contracts' | 'matters' | 'documents' | 'contacts'

export default function EntityHubClient({
  locale,
  entity,
}: {
  locale: Locale
  entity: EntityPayload
}) {
  const t = createTranslator(locale)
  const [activeTab, setActiveTab] = useState<HubTab>('accounts')

  const tabs: { id: HubTab; label: string }[] = [
    { id: 'accounts', label: t('entityTabAccounts') },
    { id: 'contracts', label: t('entityTabContracts') },
    { id: 'matters', label: t('entityTabMatters') },
    { id: 'documents', label: t('entityTabDocuments') },
    { id: 'contacts', label: t('entityTabContacts') },
  ]

  const roleLabel =
    entity.nodeRole === 'COMPANY'
      ? t('nodeRoleCompany')
      : entity.nodeRole === 'VEHICLE'
        ? t('nodeRoleVehicle')
        : entity.nodeRole === 'YACHT'
          ? t('nodeRoleYacht')
          : t('nodeRoleProperty')

  const roleBadgeClass =
    entity.nodeRole === 'COMPANY'
      ? 'bg-[#007AFF]/10 text-[#007AFF]'
      : entity.nodeRole === 'VEHICLE'
        ? 'bg-amber-500/10 text-amber-800'
        : entity.nodeRole === 'YACHT'
          ? 'bg-sky-500/10 text-sky-700'
          : 'bg-emerald-500/10 text-emerald-700'

  return (
    <div>
      <div className="mb-4">
        <Link
          href="/entities"
          className="text-sm font-semibold text-[#007AFF] hover:text-[#0066CC]"
        >
          ← {t('backToEntities')}
        </Link>
      </div>

      <div className="mb-6 rounded-3xl border border-gray-100 bg-white px-5 py-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold text-gray-900">{entity.name}</h1>
          <span className={`rounded-lg px-2 py-1 text-[10px] font-bold ${roleBadgeClass}`}>
            {roleLabel}
          </span>
        </div>
        <p className="mt-2 text-sm text-gray-500">{entity.pathLabel}</p>

        {entity.childEntities.length > 0 && (
          <div className="mt-4 border-t border-gray-100 pt-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
              {t('entityChildProperties')}
            </div>
            <div className="flex flex-wrap gap-2">
              {entity.childEntities.map((child) => (
                <Link
                  key={child.id}
                  href={`/entities/${child.id}`}
                  className="rounded-xl bg-[#F2F2F7] px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-[#007AFF]/12 hover:text-[#007AFF]"
                >
                  {child.name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="sticky top-0 z-10 -mx-4 border-b border-gray-200 bg-[#F2F2F7]/95 px-4 backdrop-blur sm:mx-0 sm:px-0">
        <div className="flex space-x-5 overflow-x-auto pb-3 pt-1 scrollbar-hide text-base font-semibold">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-b-2 border-[#007AFF] text-[#007AFF]'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 rounded-3xl border border-gray-100 bg-white px-5 py-10 text-center text-sm text-gray-500">
        {t('entityTabPlaceholder')}
      </div>
    </div>
  )
}
