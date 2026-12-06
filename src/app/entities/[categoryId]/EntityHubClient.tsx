'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { createTranslator, formatCurrency, type Locale } from '@/lib/i18n'
import type { CategoryNodeRole } from '@/lib/categoryNodeRole'
import type {
  EntityHubActivityItem,
  EntityHubAggregates,
  EntityHubContractItem,
  EntityHubRecordItem,
} from '@/app/actions/entityHub'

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

function formatShortDate(iso: string, locale: Locale) {
  const dateLocale = locale === 'en' ? 'en-HK' : 'zh-HK'
  return new Date(iso).toLocaleDateString(dateLocale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function statusLabel(t: ReturnType<typeof createTranslator>, status: string) {
  if (status === 'PENDING') return t('pendingApproval')
  if (status === 'PENDING_PAYMENT') return t('pendingPayment')
  if (status === 'REJECTED') return t('reviewerRejected')
  return t('approvedStored')
}

export default function EntityHubClient({
  locale,
  entity,
  aggregates,
}: {
  locale: Locale
  entity: EntityPayload
  aggregates: EntityHubAggregates
}) {
  const t = createTranslator(locale)
  const [activeTab, setActiveTab] = useState<HubTab>('accounts')
  const [keyword, setKeyword] = useState('')

  const tabs: { id: HubTab; label: string; count?: number }[] = [
    { id: 'accounts', label: t('entityTabAccounts'), count: aggregates.records.length },
    { id: 'contracts', label: t('entityTabContracts'), count: aggregates.contracts.length },
    { id: 'matters', label: t('entityTabMatters'), count: aggregates.activities.length },
    { id: 'documents', label: t('entityTabDocuments') },
    { id: 'contacts', label: t('entityTabContacts') },
  ]

  const roleLabel =
    entity.nodeRole === 'COMPANY'
      ? t('nodeRoleCompany')
      : entity.nodeRole === 'PERSON'
        ? t('nodeRolePerson')
        : entity.nodeRole === 'EQUIPMENT'
          ? t('nodeRoleEquipment')
          : entity.nodeRole === 'VEHICLE'
            ? t('nodeRoleVehicle')
            : entity.nodeRole === 'YACHT'
              ? t('nodeRoleYacht')
              : t('nodeRoleProperty')

  const roleBadgeClass =
    entity.nodeRole === 'COMPANY'
      ? 'bg-[#007AFF]/10 text-[#007AFF]'
      : entity.nodeRole === 'PERSON'
        ? 'bg-violet-500/10 text-violet-700'
        : entity.nodeRole === 'EQUIPMENT'
          ? 'bg-stone-500/10 text-stone-700'
          : entity.nodeRole === 'VEHICLE'
            ? 'bg-amber-500/10 text-amber-800'
            : entity.nodeRole === 'YACHT'
              ? 'bg-sky-500/10 text-sky-700'
              : 'bg-emerald-500/10 text-emerald-700'

  const normalizedKeyword = keyword.trim().toLowerCase()

  const filteredRecords = useMemo(() => {
    if (!normalizedKeyword) return aggregates.records
    return aggregates.records.filter((row) =>
      [row.content, row.note, row.categoryPath, row.userName, row.status, row.type]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedKeyword)),
    )
  }, [aggregates.records, normalizedKeyword])

  const filteredContracts = useMemo(() => {
    if (!normalizedKeyword) return aggregates.contracts
    return aggregates.contracts.filter((row) =>
      [row.title, row.categoryPath, row.poolName, row.type]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedKeyword)),
    )
  }, [aggregates.contracts, normalizedKeyword])

  const filteredActivities = useMemo(() => {
    if (!normalizedKeyword) return aggregates.activities
    return aggregates.activities.filter((row) =>
      [row.title, row.content, row.categoryPath, row.userName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedKeyword)),
    )
  }, [aggregates.activities, normalizedKeyword])

  const showSearch = activeTab === 'accounts' || activeTab === 'contracts' || activeTab === 'matters'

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
        <p className="mt-1 text-xs text-gray-400">
          {t('entitySubtreeHint').replace('{count}', String(aggregates.subtreeCount))}
        </p>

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
              {typeof tab.count === 'number' ? (
                <span className="ml-1 text-xs font-medium text-gray-400">({tab.count})</span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {showSearch && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <input
            type="search"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('entityHubSearchPlaceholder')}
            className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 sm:max-w-md"
          />
          {activeTab === 'accounts' && aggregates.canViewRecords && (
            <Link
              href={`/report?categoryId=${encodeURIComponent(entity.id)}`}
              className="text-sm font-semibold text-[#007AFF] hover:text-[#0066CC]"
            >
              {t('entityOpenInReport')} →
            </Link>
          )}
          {activeTab === 'contracts' && aggregates.canViewContracts && (
            <Link href="/contracts" className="text-sm font-semibold text-[#007AFF] hover:text-[#0066CC]">
              {t('entityOpenInContracts')} →
            </Link>
          )}
          {activeTab === 'matters' && aggregates.canViewActivities && (
            <Link href="/activities" className="text-sm font-semibold text-[#007AFF] hover:text-[#0066CC]">
              {t('entityOpenInMatters')} →
            </Link>
          )}
        </div>
      )}

      <div className="mt-4">
        {activeTab === 'accounts' && (
          <AccountsPanel
            locale={locale}
            t={t}
            entityId={entity.id}
            canView={aggregates.canViewRecords}
            rows={filteredRecords}
          />
        )}
        {activeTab === 'contracts' && (
          <ContractsPanel
            locale={locale}
            t={t}
            canView={aggregates.canViewContracts}
            rows={filteredContracts}
          />
        )}
        {activeTab === 'matters' && (
          <MattersPanel
            locale={locale}
            t={t}
            canView={aggregates.canViewActivities}
            rows={filteredActivities}
          />
        )}
        {(activeTab === 'documents' || activeTab === 'contacts') && (
          <div className="rounded-3xl border border-gray-100 bg-white px-5 py-10 text-center text-sm text-gray-500">
            {t('entityTabPlaceholder')}
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-3xl border border-gray-100 bg-white px-5 py-10 text-center text-sm text-gray-500">
      {message}
    </div>
  )
}

function AccountsPanel({
  locale,
  t,
  entityId,
  canView,
  rows,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  entityId: string
  canView: boolean
  rows: EntityHubRecordItem[]
}) {
  if (!canView) return <EmptyState message={t('entityNoPermissionRecords')} />
  if (rows.length === 0) return <EmptyState message={t('entityNoRecords')} />

  return (
    <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white">
      <ul className="divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={`/report?categoryId=${encodeURIComponent(entityId)}&open=${encodeURIComponent(row.id)}`}
              className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-[#F2F2F7]/80 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-gray-900">
                    {row.content?.trim() || row.note?.trim() || t('content')}
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                      row.type === 'INCOME'
                        ? 'bg-emerald-500/10 text-emerald-700'
                        : 'bg-rose-500/10 text-rose-700'
                    }`}
                  >
                    {row.type === 'INCOME' ? t('income') : t('expense')}
                  </span>
                  <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
                    {statusLabel(t, row.status)}
                  </span>
                </div>
                <div className="mt-1 truncate text-xs text-gray-500">
                  {formatShortDate(row.date, locale)}
                  {row.categoryPath ? ` · ${row.categoryPath}` : ''}
                  {row.userName ? ` · ${row.userName}` : ''}
                </div>
              </div>
              <div className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">
                {formatCurrency(locale, row.amount)}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ContractsPanel({
  locale,
  t,
  canView,
  rows,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  canView: boolean
  rows: EntityHubContractItem[]
}) {
  if (!canView) return <EmptyState message={t('entityNoPermissionContracts')} />
  if (rows.length === 0) return <EmptyState message={t('entityNoContracts')} />

  return (
    <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white">
      <ul className="divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={`/contracts?open=${encodeURIComponent(row.id)}`}
              className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-[#F2F2F7]/80 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-gray-900">{row.title}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                      row.type === 'INCOME'
                        ? 'bg-emerald-500/10 text-emerald-700'
                        : 'bg-rose-500/10 text-rose-700'
                    }`}
                  >
                    {row.type === 'INCOME' ? t('income') : t('expense')}
                  </span>
                </div>
                <div className="mt-1 truncate text-xs text-gray-500">
                  {formatShortDate(row.effectiveDate, locale)} → {formatShortDate(row.expiryDate, locale)}
                  {row.categoryPath ? ` · ${row.categoryPath}` : ''}
                  {row.poolName ? ` · ${row.poolName}` : ''}
                </div>
              </div>
              <div className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">
                {formatCurrency(locale, row.amount)}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

function MattersPanel({
  locale,
  t,
  canView,
  rows,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  canView: boolean
  rows: EntityHubActivityItem[]
}) {
  if (!canView) return <EmptyState message={t('entityNoPermissionMatters')} />
  if (rows.length === 0) return <EmptyState message={t('entityNoMatters')} />

  return (
    <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white">
      <ul className="divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={`/activities?open=${encodeURIComponent(row.id)}`}
              className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-[#F2F2F7]/80 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-gray-900">{row.title}</span>
                  {row.visibility === 'PRIVATE' && (
                    <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
                      {t('privateActivity')}
                    </span>
                  )}
                </div>
                <div className="mt-1 truncate text-xs text-gray-500">
                  {formatShortDate(row.eventDate, locale)}
                  {row.categoryPath ? ` · ${row.categoryPath}` : ''}
                  {row.userName ? ` · ${row.userName}` : ''}
                </div>
                {row.content?.trim() ? (
                  <div className="mt-0.5 truncate text-xs text-gray-400">{row.content}</div>
                ) : null}
              </div>
              <div className="shrink-0 text-xs font-semibold text-[#007AFF]">{t('detail')} →</div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
