'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createTranslator, formatCurrency, type Locale } from '@/lib/i18n'
import type { CategoryNodeRole } from '@/lib/categoryNodeRole'
import {
  MAX_PDF_PAGES,
  openAttachment,
  prepareAttachments,
  type ClientAttachment,
} from '@/lib/image'
import { createDocument, deleteDocument } from '@/app/actions/document'
import { createContact, deleteContact, updateContact } from '@/app/actions/contact'
import {
  convertEntityHubRecurring,
  createEntityHubActivity,
  createEntityHubContract,
  createEntityHubRecord,
  createEntityHubRecurring,
  type EntityHubActivityItem,
  type EntityHubAggregates,
  type EntityHubContractItem,
  type EntityHubRecordItem,
  type EntityHubRecurringItem,
} from '@/app/actions/entityHub'
import { RECURRING_INTERVAL_PRESETS } from '@/lib/recurring'
import {
  DOCUMENT_KINDS,
  MEMBER_VISIBLE_DOCUMENT_KINDS,
  type DocumentKindValue,
  type EntityHubDocumentItem,
} from '@/lib/entityDocument'
import {
  CONTACT_ROLE_KINDS,
  type ContactRoleKindValue,
  type EntityHubContactItem,
} from '@/lib/entityContact'
import PendingAttachmentsField from '@/components/PendingAttachmentsField'
import { usePendingAttachments } from '@/lib/pendingAttachments'
import type { LedgerAttachmentKindValue } from '@/lib/ledgerAttachment'

type HubPoolOption = {
  id: string
  name: string
}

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

type HubTab = 'accounts' | 'contracts' | 'matters' | 'recurring' | 'documents' | 'contacts'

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

function docKindLabel(t: ReturnType<typeof createTranslator>, kind: DocumentKindValue) {
  switch (kind) {
    case 'AUDIT':
      return t('docKindAudit')
    case 'GOV':
      return t('docKindGov')
    case 'ADMIN':
      return t('docKindAdmin')
    case 'LICENSE':
      return t('docKindLicense')
    case 'CONTRACT_COPY':
      return t('docKindContractCopy')
    default:
      return t('docKindOther')
  }
}

function contactRoleLabel(t: ReturnType<typeof createTranslator>, kind: ContactRoleKindValue) {
  switch (kind) {
    case 'AUDITOR':
      return t('contactRoleAuditor')
    case 'LAW_FIRM':
      return t('contactRoleLawFirm')
    case 'MAINTENANCE':
      return t('contactRoleMaintenance')
    case 'LICENSE_AGENT':
      return t('contactRoleLicenseAgent')
    case 'VENDOR':
      return t('contactRoleVendor')
    default:
      return t('contactRoleOther')
  }
}

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function EntityHubClient({
  locale,
  entity,
  aggregates,
  pools,
}: {
  locale: Locale
  entity: EntityPayload
  aggregates: EntityHubAggregates
  pools: HubPoolOption[]
}) {
  const t = createTranslator(locale)
  const [activeTab, setActiveTab] = useState<HubTab>('accounts')
  const [keyword, setKeyword] = useState('')
  const [docKindFilter, setDocKindFilter] = useState<'ALL' | DocumentKindValue>('ALL')
  const [roleKindFilter, setRoleKindFilter] = useState<'ALL' | ContactRoleKindValue>('ALL')

  const tabs: { id: HubTab; label: string; count?: number }[] = [
    { id: 'accounts', label: t('entityTabAccounts'), count: aggregates.records.length },
    { id: 'contracts', label: t('entityTabContracts'), count: aggregates.contracts.length },
    { id: 'matters', label: t('entityTabMatters'), count: aggregates.activities.length },
    ...(aggregates.canViewRecurring
      ? [
          {
            id: 'recurring' as const,
            label: t('entityTabRecurring'),
            count: aggregates.recurring.length,
          },
        ]
      : []),
    { id: 'documents', label: t('entityTabDocuments'), count: aggregates.documents.length },
    { id: 'contacts', label: t('entityTabContacts'), count: aggregates.contacts.length },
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

  const filteredDocuments = useMemo(() => {
    let rows = aggregates.documents
    if (docKindFilter !== 'ALL') {
      rows = rows.filter((row) => row.docKind === docKindFilter)
    }
    if (!normalizedKeyword) return rows
    return rows.filter((row) =>
      [row.title, row.note, row.categoryName, row.uploaderName, row.docKind]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedKeyword)),
    )
  }, [aggregates.documents, docKindFilter, normalizedKeyword])

  const filteredContacts = useMemo(() => {
    let rows = aggregates.contacts
    if (roleKindFilter !== 'ALL') {
      rows = rows.filter((row) => row.roleKind === roleKindFilter)
    }
    if (!normalizedKeyword) return rows
    return rows.filter((row) =>
      [row.name, row.org, row.phone, row.email, row.note, row.categoryName, row.roleKind]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedKeyword)),
    )
  }, [aggregates.contacts, roleKindFilter, normalizedKeyword])

  const filteredRecurring = useMemo(() => {
    if (!normalizedKeyword) return aggregates.recurring
    return aggregates.recurring.filter((row) =>
      [row.title, row.content, row.note, row.categoryPath, row.poolName, row.type]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedKeyword)),
    )
  }, [aggregates.recurring, normalizedKeyword])

  const showSearch =
    activeTab === 'accounts' ||
    activeTab === 'contracts' ||
    activeTab === 'matters' ||
    activeTab === 'recurring' ||
    activeTab === 'documents' ||
    activeTab === 'contacts'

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
          <div className="flex w-full flex-col gap-3 sm:max-w-xl sm:flex-row sm:items-center">
            <input
              type="search"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={t('entityHubSearchPlaceholder')}
              className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2"
            />
            {activeTab === 'documents' && (
              <label className="flex shrink-0 items-center gap-2 text-sm text-gray-600">
                <span className="whitespace-nowrap">{t('entityDocKindFilter')}</span>
                <select
                  value={docKindFilter}
                  onChange={(event) =>
                    setDocKindFilter(event.target.value as 'ALL' | DocumentKindValue)
                  }
                  className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2"
                >
                  <option value="ALL">{t('entityDocKindAll')}</option>
                  {(aggregates.canUploadDocuments
                    ? DOCUMENT_KINDS
                    : MEMBER_VISIBLE_DOCUMENT_KINDS
                  ).map((kind) => (
                    <option key={kind} value={kind}>
                      {docKindLabel(t, kind)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {activeTab === 'contacts' && (
              <label className="flex shrink-0 items-center gap-2 text-sm text-gray-600">
                <span className="whitespace-nowrap">{t('entityRoleKindFilter')}</span>
                <select
                  value={roleKindFilter}
                  onChange={(event) =>
                    setRoleKindFilter(event.target.value as 'ALL' | ContactRoleKindValue)
                  }
                  className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2"
                >
                  <option value="ALL">{t('entityRoleKindAll')}</option>
                  {CONTACT_ROLE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {contactRoleLabel(t, kind)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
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
          {activeTab === 'recurring' && aggregates.canViewRecurring && (
            <Link href="/recurring" className="text-sm font-semibold text-[#007AFF] hover:text-[#0066CC]">
              {t('entityOpenInRecurring')} →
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
            canCreate={aggregates.canCreateRecords}
            pools={pools}
            rows={filteredRecords}
            filteredEmpty={Boolean(normalizedKeyword) && filteredRecords.length === 0}
          />
        )}
        {activeTab === 'contracts' && (
          <ContractsPanel
            locale={locale}
            t={t}
            entityId={entity.id}
            canView={aggregates.canViewContracts}
            canCreate={aggregates.canCreateContracts}
            pools={pools}
            rows={filteredContracts}
            filteredEmpty={Boolean(normalizedKeyword) && filteredContracts.length === 0}
          />
        )}
        {activeTab === 'matters' && (
          <MattersPanel
            locale={locale}
            t={t}
            entityId={entity.id}
            canView={aggregates.canViewActivities}
            canCreate={aggregates.canCreateActivities}
            rows={filteredActivities}
            filteredEmpty={Boolean(normalizedKeyword) && filteredActivities.length === 0}
          />
        )}
        {activeTab === 'recurring' && (
          <RecurringPanel
            locale={locale}
            t={t}
            entityId={entity.id}
            canView={aggregates.canViewRecurring}
            canCreate={aggregates.canCreateRecurring}
            pools={pools}
            rows={filteredRecurring}
            filteredEmpty={Boolean(normalizedKeyword) && filteredRecurring.length === 0}
          />
        )}
        {activeTab === 'documents' && (
          <DocumentsPanel
            locale={locale}
            t={t}
            entityId={entity.id}
            canView={aggregates.canViewDocuments}
            canUpload={aggregates.canUploadDocuments}
            canDelete={aggregates.canDeleteDocuments}
            rows={filteredDocuments}
            filteredEmpty={
              (Boolean(normalizedKeyword) || docKindFilter !== 'ALL') &&
              filteredDocuments.length === 0
            }
          />
        )}
        {activeTab === 'contacts' && (
          <ContactsPanel
            locale={locale}
            t={t}
            entityId={entity.id}
            canView={aggregates.canViewContacts}
            canWrite={aggregates.canWriteContacts}
            canDelete={aggregates.canDeleteContacts}
            rows={filteredContacts}
            filteredEmpty={
              (Boolean(normalizedKeyword) || roleKindFilter !== 'ALL') &&
              filteredContacts.length === 0
            }
          />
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

function todayIsoDate() {
  return new Date().toISOString().split('T')[0]
}

function AccountsPanel({
  locale,
  t,
  entityId,
  canView,
  canCreate,
  pools,
  rows,
  filteredEmpty,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  entityId: string
  canView: boolean
  canCreate: boolean
  pools: HubPoolOption[]
  rows: EntityHubRecordItem[]
  filteredEmpty: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [type, setType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE')
  const [date, setDate] = useState(todayIsoDate)
  const [amount, setAmount] = useState('')
  const [content, setContent] = useState('')
  const [note, setNote] = useState('')
  const [poolId, setPoolId] = useState('')
  const [ledgerKind, setLedgerKind] = useState<LedgerAttachmentKindValue>('PAYMENT_NOTICE')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const pendingAttachments = usePendingAttachments(locale)

  function handleCreate() {
    if (!canCreate) return
    const numeric = Number(amount)
    if (!amount.trim() || !Number.isFinite(numeric) || numeric === 0) {
      setError(t('fillRequiredFields'))
      return
    }
    if (!poolId) {
      setError(t('selectPoolRequired'))
      return
    }

    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await createEntityHubRecord(entityId, {
        type,
        date,
        amount: numeric,
        content: content.trim() || undefined,
        note: note.trim() || undefined,
        poolId,
        attachments: pendingAttachments.toPayload(ledgerKind),
        initialMemo: pendingAttachments.ocrMemo.trim() || undefined,
      })
      if (!result.success) {
        setError(result.error || t('saveFailed'))
        return
      }
      setAmount('')
      setContent('')
      setNote('')
      setLedgerKind('PAYMENT_NOTICE')
      pendingAttachments.reset()
      setMessage(t('entityRecordSaved'))
      router.refresh()
    })
  }

  if (!canView) return <EmptyState message={t('entityNoPermissionRecords')} />

  return (
    <div className="space-y-4">
      {canCreate && (
        <div className="rounded-3xl border border-gray-100 bg-white px-5 py-4">
          <div className="mb-1 text-sm font-semibold text-gray-900">{t('entityAddRecord')}</div>
          <p className="mb-3 text-xs text-gray-400">{t('entityCategoryPrefillHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setType('EXPENSE')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  type === 'EXPENSE'
                    ? 'bg-rose-500/10 text-rose-700'
                    : 'bg-[#F2F2F7] text-gray-600'
                }`}
              >
                {t('expense')}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setType('INCOME')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  type === 'INCOME'
                    ? 'bg-emerald-500/10 text-emerald-700'
                    : 'bg-[#F2F2F7] text-gray-600'
                }`}
              >
                {t('income')}
              </button>
            </div>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('date')}</span>
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('amount')}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('pool')}</span>
              <select
                value={poolId}
                onChange={(event) => setPoolId(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              >
                <option value="">{t('selectPool')}</option>
                {pools.map((pool) => (
                  <option key={pool.id} value={pool.id}>
                    {pool.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('content')}</span>
              <input
                type="text"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('note')}</span>
              <input
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <PendingAttachmentsField
              locale={locale}
              attachments={pendingAttachments.attachments}
              ocrAttachmentIndex={pendingAttachments.ocrAttachmentIndex}
              attachmentNote={pendingAttachments.attachmentNote}
              ocrContext="public-record"
              disabled={pending}
              ledgerKind={ledgerKind}
              onLedgerKindChange={setLedgerKind}
              onFileChange={pendingAttachments.handleFileChange}
              onAttachmentNoteChange={pendingAttachments.updateAttachmentNote}
              onSelectIndex={pendingAttachments.selectIndex}
              onRemoveAt={pendingAttachments.removeAt}
              onOcrResolved={(payload) =>
                pendingAttachments.applyOcrPayload(payload, {
                  setContent: (updater) => setContent(updater),
                  setNote: (updater) => setNote(updater),
                  setAmount: (value) => setAmount(value),
                })
              }
            />
          </div>
          {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
          {message ? <p className="mt-3 text-sm text-[#34C759]">{message}</p> : null}
          <div className="mt-4">
            <button
              type="button"
              onClick={handleCreate}
              disabled={pending || !amount.trim() || !poolId}
              className="rounded-xl bg-[#007AFF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0066D6] disabled:opacity-50"
            >
              {pending ? t('submitting') : t('entityAddRecord')}
            </button>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          message={filteredEmpty ? t('entityHubSearchNoResults') : t('entityNoRecords')}
        />
      ) : (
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
      )}
    </div>
  )
}

function ContractsPanel({
  locale,
  t,
  entityId,
  canView,
  canCreate,
  pools,
  rows,
  filteredEmpty,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  entityId: string
  canView: boolean
  canCreate: boolean
  pools: HubPoolOption[]
  rows: EntityHubContractItem[]
  filteredEmpty: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [title, setTitle] = useState('')
  const [type, setType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE')
  const [effectiveDate, setEffectiveDate] = useState(todayIsoDate)
  const [expiryDate, setExpiryDate] = useState(todayIsoDate)
  const [reminderDays, setReminderDays] = useState('15')
  const [amount, setAmount] = useState('')
  const [poolId, setPoolId] = useState('')
  const [content, setContent] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const pendingAttachments = usePendingAttachments(locale)

  function handleCreate() {
    if (!canCreate) return
    const numeric = Number(amount)
    const days = Number(reminderDays)
    if (!title.trim() || !amount.trim() || !Number.isFinite(numeric) || !Number.isFinite(days)) {
      setError(t('fillRequiredFields'))
      return
    }

    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await createEntityHubContract(entityId, {
        title: title.trim(),
        type,
        effectiveDate,
        expiryDate,
        reminderDays: days,
        amount: numeric,
        content: content.trim() || undefined,
        note: note.trim() || undefined,
        poolId: poolId || undefined,
        attachments: pendingAttachments.toPayload(),
        initialMemo: pendingAttachments.ocrMemo.trim() || undefined,
      })
      if (!result.success) {
        setError(result.error || t('saveFailed'))
        return
      }
      setTitle('')
      setAmount('')
      setContent('')
      setNote('')
      setReminderDays('15')
      pendingAttachments.reset()
      setMessage(t('entityContractSaved'))
      router.refresh()
    })
  }

  if (!canView) return <EmptyState message={t('entityNoPermissionContracts')} />

  return (
    <div className="space-y-4">
      {canCreate && (
        <div className="rounded-3xl border border-gray-100 bg-white px-5 py-4">
          <div className="mb-1 text-sm font-semibold text-gray-900">{t('entityAddContract')}</div>
          <p className="mb-3 text-xs text-gray-400">{t('entityCategoryPrefillHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('contractTitle')}</span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t('contractTitlePlaceholder')}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setType('EXPENSE')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  type === 'EXPENSE'
                    ? 'bg-rose-500/10 text-rose-700'
                    : 'bg-[#F2F2F7] text-gray-600'
                }`}
              >
                {t('expense')}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setType('INCOME')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  type === 'INCOME'
                    ? 'bg-emerald-500/10 text-emerald-700'
                    : 'bg-[#F2F2F7] text-gray-600'
                }`}
              >
                {t('income')}
              </button>
            </div>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('effectiveDate')}</span>
              <input
                type="date"
                value={effectiveDate}
                onChange={(event) => setEffectiveDate(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('expiryDate')}</span>
              <input
                type="date"
                value={expiryDate}
                onChange={(event) => setExpiryDate(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('amount')}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('reminderDays')}</span>
              <input
                type="number"
                min="0"
                value={reminderDays}
                onChange={(event) => setReminderDays(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('pool')}</span>
              <select
                value={poolId}
                onChange={(event) => setPoolId(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              >
                <option value="">—</option>
                {pools.map((pool) => (
                  <option key={pool.id} value={pool.id}>
                    {pool.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('note')}</span>
              <input
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('content')}</span>
              <input
                type="text"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <PendingAttachmentsField
              locale={locale}
              attachments={pendingAttachments.attachments}
              ocrAttachmentIndex={pendingAttachments.ocrAttachmentIndex}
              attachmentNote={pendingAttachments.attachmentNote}
              ocrContext="contract"
              disabled={pending}
              onFileChange={pendingAttachments.handleFileChange}
              onAttachmentNoteChange={pendingAttachments.updateAttachmentNote}
              onSelectIndex={pendingAttachments.selectIndex}
              onRemoveAt={pendingAttachments.removeAt}
              onOcrResolved={(payload) =>
                pendingAttachments.applyOcrPayload(payload, {
                  mode: 'light',
                  setContent: (updater) => setContent(updater),
                  setAmount: (value) => setAmount(value),
                  setTitle: (updater) => setTitle(updater),
                  setEffectiveDate: (value) => setEffectiveDate(value),
                })
              }
            />
          </div>
          {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
          {message ? <p className="mt-3 text-sm text-[#34C759]">{message}</p> : null}
          <div className="mt-4">
            <button
              type="button"
              onClick={handleCreate}
              disabled={pending || !title.trim() || !amount.trim()}
              className="rounded-xl bg-[#007AFF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0066D6] disabled:opacity-50"
            >
              {pending ? t('submitting') : t('entityAddContract')}
            </button>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          message={filteredEmpty ? t('entityHubSearchNoResults') : t('entityNoContracts')}
        />
      ) : (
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
                      {formatShortDate(row.effectiveDate, locale)} →{' '}
                      {formatShortDate(row.expiryDate, locale)}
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
      )}
    </div>
  )
}

function MattersPanel({
  locale,
  t,
  entityId,
  canView,
  canCreate,
  rows,
  filteredEmpty,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  entityId: string
  canView: boolean
  canCreate: boolean
  rows: EntityHubActivityItem[]
  filteredEmpty: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [title, setTitle] = useState('')
  const [eventDate, setEventDate] = useState(todayIsoDate)
  const [reminderDays, setReminderDays] = useState('15')
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC')
  const [content, setContent] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const pendingAttachments = usePendingAttachments(locale)

  function handleCreate() {
    if (!canCreate) return
    const days = Number(reminderDays)
    if (!title.trim() || !Number.isFinite(days)) {
      setError(t('fillRequiredFields'))
      return
    }

    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await createEntityHubActivity(entityId, {
        title: title.trim(),
        eventDate,
        reminderDays: days,
        visibility,
        content: content.trim() || undefined,
        note: note.trim() || undefined,
        attachments: pendingAttachments.toPayload(),
        initialMemo: pendingAttachments.ocrMemo.trim() || undefined,
      })
      if (!result.success) {
        setError(result.error || t('saveFailed'))
        return
      }
      setTitle('')
      setContent('')
      setNote('')
      setReminderDays('15')
      setVisibility('PUBLIC')
      pendingAttachments.reset()
      setMessage(t('entityMatterSaved'))
      router.refresh()
    })
  }

  if (!canView) return <EmptyState message={t('entityNoPermissionMatters')} />

  return (
    <div className="space-y-4">
      {canCreate && (
        <div className="rounded-3xl border border-gray-100 bg-white px-5 py-4">
          <div className="mb-1 text-sm font-semibold text-gray-900">{t('entityAddMatter')}</div>
          <p className="mb-3 text-xs text-gray-400">{t('entityCategoryPrefillHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('activityTitle')}</span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t('activityTitlePlaceholder')}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('date')}</span>
              <input
                type="date"
                value={eventDate}
                onChange={(event) => setEventDate(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <PendingAttachmentsField
              locale={locale}
              attachments={pendingAttachments.attachments}
              ocrAttachmentIndex={pendingAttachments.ocrAttachmentIndex}
              attachmentNote={pendingAttachments.attachmentNote}
              ocrContext="activity"
              ocrPlacement="footer"
              disabled={pending}
              onFileChange={pendingAttachments.handleFileChange}
              onAttachmentNoteChange={pendingAttachments.updateAttachmentNote}
              onSelectIndex={pendingAttachments.selectIndex}
              onRemoveAt={pendingAttachments.removeAt}
              onOcrResolved={(payload) =>
                pendingAttachments.applyOcrPayload(payload, {
                  setContent: (updater) => setContent(updater),
                  setNote: (updater) => setNote(updater),
                  setTitle: (updater) => setTitle(updater),
                  setDate: (value) => setEventDate(value),
                })
              }
            />
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('reminderDays')}</span>
              <input
                type="number"
                min="0"
                value={reminderDays}
                onChange={(event) => setReminderDays(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('publicActivity')} / {t('privateActivity')}</span>
              <select
                value={visibility}
                onChange={(event) => setVisibility(event.target.value as 'PUBLIC' | 'PRIVATE')}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              >
                <option value="PUBLIC">{t('publicActivity')}</option>
                <option value="PRIVATE">{t('privateActivity')}</option>
              </select>
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('note')}</span>
              <input
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('content')}</span>
              <input
                type="text"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
          </div>
          {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
          {message ? <p className="mt-3 text-sm text-[#34C759]">{message}</p> : null}
          <div className="mt-4">
            <button
              type="button"
              onClick={handleCreate}
              disabled={pending || !title.trim()}
              className="rounded-xl bg-[#007AFF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0066D6] disabled:opacity-50"
            >
              {pending ? t('submitting') : t('entityAddMatter')}
            </button>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          message={filteredEmpty ? t('entityHubSearchNoResults') : t('entityNoMatters')}
        />
      ) : (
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
      )}
    </div>
  )
}

function RecurringPanel({
  locale,
  t,
  entityId,
  canView,
  canCreate,
  pools,
  rows,
  filteredEmpty,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  entityId: string
  canView: boolean
  canCreate: boolean
  pools: HubPoolOption[]
  rows: EntityHubRecurringItem[]
  filteredEmpty: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [type, setType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [content, setContent] = useState('')
  const [note, setNote] = useState('')
  const [intervalMonths, setIntervalMonths] = useState(1)
  const [nextDueDate, setNextDueDate] = useState(todayIsoDate)
  const [reminderDays, setReminderDays] = useState('15')
  const [poolId, setPoolId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [convertingId, setConvertingId] = useState<string | null>(null)
  const [convertAmount, setConvertAmount] = useState('')
  const [convertDate, setConvertDate] = useState(todayIsoDate)
  const [convertContent, setConvertContent] = useState('')
  const [convertNote, setConvertNote] = useState('')
  const [convertLedgerKind, setConvertLedgerKind] =
    useState<LedgerAttachmentKindValue>('PAYMENT_NOTICE')
  const createAttachments = usePendingAttachments(locale)
  const convertAttachments = usePendingAttachments(locale)

  const intervalLabel = (months: number) => {
    const preset = RECURRING_INTERVAL_PRESETS.find((item) => item.months === months)
    if (preset) return t(preset.key)
    return locale === 'en' ? `Every ${months} months` : `每 ${months} 個月`
  }

  function handleCreate() {
    if (!canCreate) return
    const numeric = Number(amount)
    const days = Number(reminderDays)
    if (
      !title.trim() ||
      !amount.trim() ||
      !poolId ||
      !Number.isFinite(numeric) ||
      numeric === 0 ||
      !Number.isFinite(days)
    ) {
      setError(t('fillRequiredFields'))
      return
    }

    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await createEntityHubRecurring(entityId, {
        type,
        title: title.trim(),
        content: content.trim() || undefined,
        note: note.trim() || undefined,
        amount: numeric,
        intervalMonths,
        nextDueDate,
        reminderDays: days,
        poolId,
        attachments: createAttachments.toPayload(),
      })
      if (!result.success) {
        setError(result.error || t('saveFailed'))
        return
      }
      setTitle('')
      setAmount('')
      setContent('')
      setNote('')
      setIntervalMonths(1)
      setNextDueDate(todayIsoDate())
      setReminderDays('15')
      createAttachments.reset()
      setMessage(t('entityRecurringSaved'))
      router.refresh()
    })
  }

  function startConvert(row: EntityHubRecurringItem) {
    if (!row.openInstanceId) return
    setConvertingId(row.openInstanceId)
    setConvertAmount(String(Math.abs(Number(row.openAmount ?? row.amount) || 0)))
    setConvertDate(todayIsoDate())
    setConvertContent(row.content?.trim() || row.title)
    setConvertNote(row.note?.trim() || '')
    setConvertLedgerKind('PAYMENT_NOTICE')
    convertAttachments.reset()
    setError(null)
    setMessage(null)
  }

  function handleConvert() {
    if (!convertingId) return
    const numeric = Number(convertAmount)
    if (!convertAmount.trim() || !Number.isFinite(numeric) || numeric === 0) {
      setError(t('fillRequiredFields'))
      return
    }

    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await convertEntityHubRecurring(entityId, {
        instanceId: convertingId,
        amount: numeric,
        content: convertContent.trim() || undefined,
        note: convertNote.trim() || undefined,
        date: convertDate,
        attachments: convertAttachments.toPayload(convertLedgerKind),
        initialMemo: convertAttachments.ocrMemo.trim() || undefined,
      })
      if (!result.success) {
        setError(result.error || t('saveFailed'))
        return
      }
      setConvertingId(null)
      convertAttachments.reset()
      setConvertLedgerKind('PAYMENT_NOTICE')
      setMessage(t('recurringConverted'))
      router.refresh()
    })
  }

  if (!canView) return <EmptyState message={t('entityNoPermissionRecurring')} />

  return (
    <div className="space-y-4">
      {canCreate && (
        <div className="rounded-3xl border border-gray-100 bg-white px-5 py-4">
          <div className="mb-1 text-sm font-semibold text-gray-900">{t('entityAddRecurring')}</div>
          <p className="mb-3 text-xs text-gray-400">{t('entityCategoryPrefillHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setType('EXPENSE')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  type === 'EXPENSE'
                    ? 'bg-rose-500/10 text-rose-700'
                    : 'bg-[#F2F2F7] text-gray-600'
                }`}
              >
                {t('expense')}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setType('INCOME')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  type === 'INCOME'
                    ? 'bg-emerald-500/10 text-emerald-700'
                    : 'bg-[#F2F2F7] text-gray-600'
                }`}
              >
                {t('income')}
              </button>
            </div>
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('documentTitle')}</span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t('activityTitle')}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('amount')}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('pool')}</span>
              <select
                value={poolId}
                onChange={(event) => setPoolId(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              >
                <option value="">—</option>
                {pools.map((pool) => (
                  <option key={pool.id} value={pool.id}>
                    {pool.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('recurringInterval')}</span>
              <select
                value={intervalMonths}
                onChange={(event) => setIntervalMonths(Number(event.target.value))}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              >
                {RECURRING_INTERVAL_PRESETS.map((preset) => (
                  <option key={preset.months} value={preset.months}>
                    {t(preset.key)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('nextDueDate')}</span>
              <input
                type="date"
                value={nextDueDate}
                onChange={(event) => setNextDueDate(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('reminderDays')}</span>
              <input
                type="number"
                min="0"
                value={reminderDays}
                onChange={(event) => setReminderDays(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('note')}</span>
              <input
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('content')}</span>
              <input
                type="text"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <PendingAttachmentsField
              locale={locale}
              attachments={createAttachments.attachments}
              ocrAttachmentIndex={createAttachments.ocrAttachmentIndex}
              attachmentNote={createAttachments.attachmentNote}
              ocrContext="recurring"
              disabled={pending}
              onFileChange={createAttachments.handleFileChange}
              onAttachmentNoteChange={createAttachments.updateAttachmentNote}
              onSelectIndex={createAttachments.selectIndex}
              onRemoveAt={createAttachments.removeAt}
              onOcrResolved={(payload) =>
                createAttachments.applyOcrPayload(payload, {
                  setContent: (updater) => setContent(updater),
                  setNote: (updater) => setNote(updater),
                  setAmount: (value) => setAmount(value),
                  setTitle: (updater) => setTitle(updater),
                })
              }
            />
          </div>
          {error && !convertingId ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
          {message && !convertingId ? (
            <p className="mt-3 text-sm text-[#34C759]">{message}</p>
          ) : null}
          <div className="mt-4">
            <button
              type="button"
              onClick={handleCreate}
              disabled={pending || !title.trim() || !poolId}
              className="rounded-xl bg-[#007AFF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0066D6] disabled:opacity-50"
            >
              {pending ? t('submitting') : t('entityAddRecurring')}
            </button>
          </div>
        </div>
      )}

      {convertingId ? (
        <div className="rounded-3xl border border-[#34C759]/30 bg-white px-5 py-4">
          <div className="mb-1 text-sm font-semibold text-gray-900">{t('entityConvertToRecord')}</div>
          <p className="mb-3 text-xs text-gray-400">{t('entityCategoryPrefillHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('amount')}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={convertAmount}
                onChange={(event) => setConvertAmount(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('date')}</span>
              <input
                type="date"
                value={convertDate}
                onChange={(event) => setConvertDate(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('content')}</span>
              <input
                type="text"
                value={convertContent}
                onChange={(event) => setConvertContent(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('note')}</span>
              <input
                type="text"
                value={convertNote}
                onChange={(event) => setConvertNote(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <PendingAttachmentsField
              locale={locale}
              attachments={convertAttachments.attachments}
              ocrAttachmentIndex={convertAttachments.ocrAttachmentIndex}
              attachmentNote={convertAttachments.attachmentNote}
              ocrContext="public-record"
              disabled={pending}
              ledgerKind={convertLedgerKind}
              onLedgerKindChange={setConvertLedgerKind}
              onFileChange={convertAttachments.handleFileChange}
              onAttachmentNoteChange={convertAttachments.updateAttachmentNote}
              onSelectIndex={convertAttachments.selectIndex}
              onRemoveAt={convertAttachments.removeAt}
              onOcrResolved={(payload) =>
                convertAttachments.applyOcrPayload(payload, {
                  setContent: (updater) => setConvertContent(updater),
                  setNote: (updater) => setConvertNote(updater),
                  setAmount: (value) => setConvertAmount(value),
                })
              }
            />
          </div>
          {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleConvert}
              disabled={pending}
              className="rounded-xl bg-[#34C759] px-5 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50"
            >
              {pending ? t('submitting') : t('entityConvertToRecord')}
            </button>
            <button
              type="button"
              onClick={() => {
                setConvertingId(null)
                convertAttachments.reset()
              }}
              disabled={pending}
              className="rounded-xl bg-gray-100 px-5 py-2.5 text-sm font-semibold text-gray-700 disabled:opacity-50"
            >
              {t('cancel')}
            </button>
          </div>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          message={filteredEmpty ? t('entityHubSearchNoResults') : t('entityNoRecurring')}
        />
      ) : (
        <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white">
          <ul className="divide-y divide-gray-100">
            {rows.map((row) => (
              <li key={row.id} className="px-4 py-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-gray-900">{row.title}</span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          row.type === 'INCOME'
                            ? 'bg-emerald-500/10 text-emerald-700'
                            : 'bg-rose-500/10 text-rose-700'
                        }`}
                      >
                        {row.type === 'INCOME' ? t('income') : t('expense')}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                      {intervalLabel(row.intervalMonths)} · {t('nextDueDate')}:{' '}
                      {formatShortDate(row.nextDueDate, locale)}
                      {row.categoryPath ? ` · ${row.categoryPath}` : ''}
                      {row.poolName ? ` · ${row.poolName}` : ''}
                    </div>
                    <div className="mt-1 text-sm font-semibold tabular-nums text-gray-900">
                      {formatCurrency(locale, Math.abs(Number(row.openAmount ?? row.amount) || 0))}
                    </div>
                    {row.content?.trim() ? (
                      <div className="mt-0.5 truncate text-xs text-gray-400">{row.content}</div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {row.openInstanceId ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => startConvert(row)}
                        className="rounded-xl bg-[#34C759] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {t('entityConvertToRecord')}
                      </button>
                    ) : null}
                    <Link
                      href={`/recurring?open=${encodeURIComponent(row.id)}`}
                      className="rounded-xl bg-[#F2F2F7] px-3 py-2 text-xs font-semibold text-[#007AFF]"
                    >
                      {t('detail')} →
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {message && convertingId === null && !canCreate ? (
        <p className="text-sm text-[#34C759]">{message}</p>
      ) : null}
    </div>
  )
}

function DocumentsPanel({
  locale,
  t,
  entityId,
  canView,
  canUpload,
  canDelete,
  rows,
  filteredEmpty,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  entityId: string
  canView: boolean
  canUpload: boolean
  canDelete: boolean
  rows: EntityHubDocumentItem[]
  filteredEmpty: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [title, setTitle] = useState('')
  const [docKind, setDocKind] = useState<DocumentKindValue>('OTHER')
  const [note, setNote] = useState('')
  const [files, setFiles] = useState<ClientAttachment[]>([])
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  if (!canView) return <EmptyState message={t('entityNoPermissionDocuments')} />

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setError(null)
    setMessage(null)
    setPreparing(true)
    try {
      const result = await prepareAttachments(file)
      const prepared = result.attachments
      if (result.truncated) {
        setMessage(
          t('pdfPagesTruncated')
            .replace('{{total}}', String(result.totalPages))
            .replace('{{max}}', String(MAX_PDF_PAGES)),
        )
      }
      setFiles(prepared)
      if (!title.trim()) {
        const base = file.name.replace(/\.[^.]+$/, '').trim()
        if (base) setTitle(base)
      }
    } catch (err: any) {
      setFiles([])
      setError(err?.message || t('ocrInvalidImage'))
    } finally {
      setPreparing(false)
    }
  }

  function handleUpload() {
    if (!canUpload || files.length === 0) {
      setError(t('documentFileRequired'))
      return
    }

    setError(null)
    setMessage(null)
    startTransition(async () => {
      let uploaded = 0
      for (const file of files) {
        const result = await createDocument({
          categoryId: entityId,
          title: title.trim() || null,
          docKind,
          note: note.trim() || null,
          file: { url: file.url, size: file.size, note: file.note },
        })
        if (!result.success) {
          setError(result.error || t('saveFailed'))
          router.refresh()
          return
        }
        uploaded += 1
      }
      setFiles([])
      setNote('')
      setTitle('')
      setDocKind('OTHER')
      setMessage(
        uploaded > 1
          ? `${t('documentUploaded')} (${uploaded})`
          : t('documentUploaded'),
      )
      router.refresh()
    })
  }

  function handleDelete(documentId: string) {
    if (!canDelete) return
    if (!window.confirm(t('deleteDocumentConfirm'))) return

    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await deleteDocument(documentId)
      if (!result.success) {
        setError(result.error || t('saveFailed'))
        return
      }
      router.refresh()
    })
  }

  const busy = pending || preparing

  return (
    <div className="space-y-4">
      {canUpload && (
        <div className="rounded-3xl border border-gray-100 bg-white px-5 py-4">
          <div className="mb-3 text-sm font-semibold text-gray-900">{t('entityUploadDocument')}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('documentTitle')}</span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t('documentTitlePlaceholder')}
                disabled={busy}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('entityDocKindFilter')}</span>
              <select
                value={docKind}
                onChange={(event) => setDocKind(event.target.value as DocumentKindValue)}
                disabled={busy}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              >
                {DOCUMENT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {docKindLabel(t, kind)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-gray-600 sm:col-span-2">
              <span className="mb-1.5 block font-medium text-gray-700">{t('documentNote')}</span>
              <input
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={busy}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <div className="sm:col-span-2">
              <input
                type="file"
                accept="image/*,application/pdf"
                disabled={busy}
                onChange={handleFileChange}
                className="w-full text-sm text-gray-600 file:mr-4 file:rounded-xl file:border-0 file:bg-[#007AFF]/10 file:px-5 file:py-2.5 file:text-sm file:font-semibold file:text-[#007AFF] disabled:opacity-60"
              />
              {files.length > 0 && (
                <p className="mt-2 text-xs text-[#34C759]">
                  {files.length} · {formatFileSize(files.reduce((sum, item) => sum + item.size, 0))}
                </p>
              )}
            </div>
          </div>
          {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
          {message ? <p className="mt-3 text-sm text-[#34C759]">{message}</p> : null}
          <div className="mt-4">
            <button
              type="button"
              onClick={handleUpload}
              disabled={busy || files.length === 0}
              className="rounded-xl bg-[#007AFF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0066D6] disabled:opacity-50"
            >
              {busy ? t('documentUploading') : t('entityUploadDocument')}
            </button>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          message={filteredEmpty ? t('entityHubSearchNoResults') : t('entityNoDocuments')}
        />
      ) : (
        <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white">
          <ul className="divide-y divide-gray-100">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900">
                      {row.title?.trim() || t('entityTabDocuments')}
                    </span>
                    <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
                      {docKindLabel(t, row.docKind)}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs text-gray-500">
                    {formatShortDate(row.createdAt, locale)}
                    {row.categoryName ? ` · ${row.categoryName}` : ''}
                    {row.uploaderName ? ` · ${row.uploaderName}` : ''}
                    {` · ${formatFileSize(row.size)}`}
                  </div>
                  {row.note?.trim() ? (
                    <div className="mt-0.5 truncate text-xs text-gray-400">{row.note}</div>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openAttachment(row.fileUrl)}
                    className="text-xs font-semibold text-[#007AFF] hover:text-[#0066CC]"
                  >
                    {t('documentOpenFile')}
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(row.id)}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50"
                    >
                      {t('deleteDocument')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function ContactsPanel({
  locale,
  t,
  entityId,
  canView,
  canWrite,
  canDelete,
  rows,
  filteredEmpty,
}: {
  locale: Locale
  t: ReturnType<typeof createTranslator>
  entityId: string
  canView: boolean
  canWrite: boolean
  canDelete: boolean
  rows: EntityHubContactItem[]
  filteredEmpty: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [org, setOrg] = useState('')
  const [roleKind, setRoleKind] = useState<ContactRoleKindValue>('OTHER')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  if (!canView) return <EmptyState message={t('entityNoPermissionContacts')} />

  function resetForm() {
    setEditingId(null)
    setName('')
    setOrg('')
    setRoleKind('OTHER')
    setPhone('')
    setEmail('')
    setNote('')
  }

  function startEdit(row: EntityHubContactItem) {
    setEditingId(row.id)
    setName(row.name)
    setOrg(row.org ?? '')
    setRoleKind(row.roleKind)
    setPhone(row.phone ?? '')
    setEmail(row.email ?? '')
    setNote(row.note ?? '')
    setError(null)
    setMessage(null)
  }

  function handleSave() {
    if (!canWrite) return
    if (!name.trim()) {
      setError(t('contactNameRequired'))
      return
    }

    setError(null)
    setMessage(null)
    startTransition(async () => {
      const payload = {
        name: name.trim(),
        org: org.trim() || null,
        roleKind,
        phone: phone.trim() || null,
        email: email.trim() || null,
        note: note.trim() || null,
      }
      const result = editingId
        ? await updateContact(editingId, payload)
        : await createContact({ categoryId: entityId, ...payload })

      if (!result.success) {
        setError(result.error || t('saveFailed'))
        return
      }

      resetForm()
      setMessage(t('contactSaved'))
      router.refresh()
    })
  }

  function handleDelete(contactId: string) {
    if (!canDelete) return
    if (!window.confirm(t('deleteContactConfirm'))) return

    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await deleteContact(contactId)
      if (!result.success) {
        setError(result.error || t('saveFailed'))
        return
      }
      if (editingId === contactId) resetForm()
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="rounded-3xl border border-gray-100 bg-white px-5 py-4">
          <div className="mb-3 text-sm font-semibold text-gray-900">
            {editingId ? t('entityEditContact') : t('entityAddContact')}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('contactName')}</span>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t('contactNamePlaceholder')}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('entityRoleKindFilter')}</span>
              <select
                value={roleKind}
                onChange={(event) => setRoleKind(event.target.value as ContactRoleKindValue)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 focus:ring-2 disabled:opacity-60"
              >
                {CONTACT_ROLE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {contactRoleLabel(t, kind)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('contactOrg')}</span>
              <input
                type="text"
                value={org}
                onChange={(event) => setOrg(event.target.value)}
                placeholder={t('contactOrgPlaceholder')}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('contactPhone')}</span>
              <input
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('contactEmail')}</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="mb-1.5 block font-medium text-gray-700">{t('contactNote')}</span>
              <input
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={pending}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60"
              />
            </label>
          </div>
          {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
          {message ? <p className="mt-3 text-sm text-[#34C759]">{message}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={pending || !name.trim()}
              className="rounded-xl bg-[#007AFF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0066D6] disabled:opacity-50"
            >
              {pending ? t('contactSaving') : editingId ? t('entityEditContact') : t('entityAddContact')}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={() => {
                  resetForm()
                  setError(null)
                  setMessage(null)
                }}
                disabled={pending}
                className="rounded-xl bg-[#F2F2F7] px-5 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-50"
              >
                {t('cancel')}
              </button>
            ) : null}
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          message={filteredEmpty ? t('entityHubSearchNoResults') : t('entityNoContacts')}
        />
      ) : (
        <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white">
          <ul className="divide-y divide-gray-100">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900">{row.name}</span>
                    <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
                      {contactRoleLabel(t, row.roleKind)}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs text-gray-500">
                    {row.org?.trim() ? `${row.org} · ` : ''}
                    {row.phone?.trim() ? (
                      <a
                        href={`tel:${row.phone}`}
                        className="font-medium text-[#007AFF] hover:text-[#0066CC]"
                      >
                        {row.phone}
                      </a>
                    ) : null}
                    {row.phone?.trim() && row.email?.trim() ? ' · ' : ''}
                    {row.email?.trim() ? (
                      <a
                        href={`mailto:${row.email}`}
                        className="font-medium text-[#007AFF] hover:text-[#0066CC]"
                      >
                        {row.email}
                      </a>
                    ) : null}
                    {!row.phone?.trim() && !row.email?.trim()
                      ? formatShortDate(row.updatedAt, locale)
                      : null}
                    {row.categoryName ? ` · ${row.categoryName}` : ''}
                  </div>
                  {row.note?.trim() ? (
                    <div className="mt-0.5 truncate text-xs text-gray-400">{row.note}</div>
                  ) : null}
                </div>
                {(canWrite || canDelete) && (
                  <div className="flex shrink-0 items-center gap-3">
                    {canWrite && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => startEdit(row)}
                        className="text-xs font-semibold text-[#007AFF] hover:text-[#0066CC] disabled:opacity-50"
                      >
                        {t('entityEditContact')}
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => handleDelete(row.id)}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50"
                      >
                        {t('deleteContact')}
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
