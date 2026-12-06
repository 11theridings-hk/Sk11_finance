'use server'

import { revalidatePath } from 'next/cache'
import prisma from '@/lib/prisma'
import { getSession } from './auth'
import { hasPublicLedgerAccess } from '@/lib/access'
import { isEntityNodeRole, type CategoryNodeRole } from '@/lib/categoryNodeRole'
import {
  categorySubtreeWhere,
  getMergedCategorySubtreeIds,
} from '@/lib/categorySubtree'
import { getEntityMergeGroup, resolveEntityCategoryFields } from './category'
import { createRecord } from './record'
import { createContract } from './contract'
import { createActivity } from './activity'
import {
  convertRecurringInstanceToRecord,
  createRecurringTemplate,
} from './recurring'
import { getPluginFlags } from './settings'
import { getCurrentLocale } from '@/lib/locale'
import { createTranslator } from '@/lib/i18n'
import type { LedgerAttachmentKindValue } from '@/lib/ledgerAttachment'

type HubAttachmentPayload = {
  url: string
  size: number
  note?: string
  ledgerKind?: LedgerAttachmentKindValue | string
}
import {
  MEMBER_VISIBLE_DOCUMENT_KINDS,
  canDeleteEntityDocuments,
  canUploadEntityDocuments,
  canViewEntityDocuments,
  type DocumentKindValue,
  type EntityHubDocumentItem,
} from '@/lib/entityDocument'
import {
  canDeleteEntityContacts,
  canViewEntityContacts,
  canWriteEntityContacts,
  isContactRoleKind,
  type ContactRoleKindValue,
  type EntityHubContactItem,
} from '@/lib/entityContact'

const HUB_LIST_LIMIT = 100

const categoryNameSelect = {
  category: { select: { id: true, name: true } },
  subCategory: { select: { id: true, name: true } },
  thirdCategory: { select: { id: true, name: true } },
} as const

function categoryPathLabel(item: {
  category?: { name: string } | null
  subCategory?: { name: string } | null
  thirdCategory?: { name: string } | null
}) {
  return [item.category?.name, item.subCategory?.name, item.thirdCategory?.name]
    .filter(Boolean)
    .join(' › ')
}

export type EntityHubRecordItem = {
  id: string
  type: string
  status: string
  date: string
  content: string | null
  note: string | null
  amount: number
  categoryPath: string
  userName: string | null
}

export type EntityHubContractItem = {
  id: string
  title: string
  type: string
  effectiveDate: string
  expiryDate: string
  amount: number
  categoryPath: string
  poolName: string | null
}

export type EntityHubActivityItem = {
  id: string
  title: string
  content: string | null
  eventDate: string
  visibility: string
  categoryPath: string
  userName: string | null
}

export type EntityHubRecurringItem = {
  id: string
  type: string
  title: string
  content: string | null
  note: string | null
  amount: number
  intervalMonths: number
  nextDueDate: string
  reminderDays: number
  categoryPath: string
  poolName: string | null
  openInstanceId: string | null
  openAmount: number | null
}

export type { EntityHubDocumentItem, DocumentKindValue, EntityHubContactItem, ContactRoleKindValue }

export type EntityHubAggregates = {
  rootCategoryId: string
  mergedCategoryIds: string[]
  subtreeCount: number
  records: EntityHubRecordItem[]
  contracts: EntityHubContractItem[]
  activities: EntityHubActivityItem[]
  documents: EntityHubDocumentItem[]
  contacts: EntityHubContactItem[]
  recurring: EntityHubRecurringItem[]
  canViewRecords: boolean
  canViewContracts: boolean
  canViewActivities: boolean
  canViewDocuments: boolean
  canUploadDocuments: boolean
  canDeleteDocuments: boolean
  canViewContacts: boolean
  canWriteContacts: boolean
  canDeleteContacts: boolean
  canViewRecurring: boolean
  canCreateRecords: boolean
  canCreateContracts: boolean
  canCreateActivities: boolean
  canCreateRecurring: boolean
}

export async function getEntityHubAggregates(
  categoryId: string,
): Promise<EntityHubAggregates | null> {
  const session = await getSession()
  if (!session) return null

  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, nodeRole: true },
  })
  if (!category || !isEntityNodeRole(category.nodeRole as CategoryNodeRole)) {
    return null
  }

  const mergeGroup = await getEntityMergeGroup(categoryId)
  if (!mergeGroup) return null
  const { canonicalId, mergedIds: mergedCategoryIds } = mergeGroup
  const subtreeIds = await getMergedCategorySubtreeIds(mergedCategoryIds)
  const taggedInSubtree = categorySubtreeWhere(subtreeIds)

  const pluginFlags = await getPluginFlags()
  const canViewRecords = hasPublicLedgerAccess(session)
  const canViewContracts = Boolean(session.isAdmin)
  const canViewActivities = true
  const canViewDocuments = canViewEntityDocuments(session)
  const canUploadDocuments = canUploadEntityDocuments(session)
  const canDeleteDocuments = canDeleteEntityDocuments(session)
  const canViewContacts = canViewEntityContacts(session)
  const canWriteContacts = canWriteEntityContacts(session)
  const canDeleteContacts = canDeleteEntityContacts(session)
  const canViewRecurring = canViewRecords && pluginFlags.recurring
  const canCreateRecords = canViewRecords
  const canCreateContracts = canViewContracts
  const canCreateActivities = canViewActivities
  const canCreateRecurring = canViewRecurring

  const empty: EntityHubAggregates = {
    rootCategoryId: canonicalId,
    mergedCategoryIds,
    subtreeCount: subtreeIds.length,
    records: [],
    contracts: [],
    activities: [],
    documents: [],
    contacts: [],
    recurring: [],
    canViewRecords,
    canViewContracts,
    canViewActivities,
    canViewDocuments,
    canUploadDocuments,
    canDeleteDocuments,
    canViewContacts,
    canWriteContacts,
    canDeleteContacts,
    canViewRecurring,
    canCreateRecords,
    canCreateContracts,
    canCreateActivities,
    canCreateRecurring,
  }

  const [records, contracts, activities, documents, contacts, recurringTemplates] =
    await Promise.all([
      canViewRecords
        ? prisma.record.findMany({
            where: {
              ...taggedInSubtree,
              ...(session.isAdmin ? {} : { status: 'APPROVED' }),
            },
            orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
            take: HUB_LIST_LIMIT,
            include: {
              ...categoryNameSelect,
              user: { select: { roleName: true } },
            },
          })
        : Promise.resolve([]),
      canViewContracts
        ? prisma.contract.findMany({
            where: taggedInSubtree,
            orderBy: [{ expiryDate: 'asc' }, { createdAt: 'desc' }],
            take: HUB_LIST_LIMIT,
            include: {
              ...categoryNameSelect,
              pool: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
      canViewActivities
        ? prisma.activity.findMany({
            where: {
              AND: [
                taggedInSubtree,
                {
                  OR: [{ visibility: 'PUBLIC' }, { userId: session.userId }],
                },
              ],
            },
            orderBy: [{ eventDate: 'asc' }, { createdAt: 'desc' }],
            take: HUB_LIST_LIMIT,
            include: {
              ...categoryNameSelect,
              user: { select: { roleName: true } },
            },
          })
        : Promise.resolve([]),
      canViewDocuments
        ? prisma.document.findMany({
            where: {
              categoryId: { in: subtreeIds },
              ...(session.isAdmin
                ? {}
                : { docKind: { in: [...MEMBER_VISIBLE_DOCUMENT_KINDS] } }),
            },
            orderBy: [{ createdAt: 'desc' }],
            take: HUB_LIST_LIMIT,
            include: {
              category: { select: { name: true } },
              uploader: { select: { roleName: true } },
            },
          })
        : Promise.resolve([]),
      canViewContacts
        ? prisma.contact.findMany({
            where: { categoryId: { in: subtreeIds } },
            orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
            take: HUB_LIST_LIMIT,
            include: {
              category: { select: { name: true } },
              creator: { select: { roleName: true } },
            },
          })
        : Promise.resolve([]),
      canViewRecurring
        ? prisma.recurringTemplate.findMany({
            where: taggedInSubtree,
            orderBy: [{ nextDueDate: 'asc' }, { createdAt: 'desc' }],
            take: HUB_LIST_LIMIT,
            include: {
              ...categoryNameSelect,
              pool: { select: { name: true } },
              instances: {
                where: { status: 'OPEN' },
                orderBy: { dueDate: 'asc' },
                take: 1,
              },
            },
          })
        : Promise.resolve([]),
    ])

  let hubRecurring = recurringTemplates
  if (canViewRecurring && recurringTemplates.length > 0) {
    const missingOpen = recurringTemplates.filter((row) => row.instances.length === 0)
    if (missingOpen.length > 0) {
      await Promise.all(
        missingOpen.map((template) =>
          ensureHubOpenInstance({
            id: template.id,
            nextDueDate: template.nextDueDate,
            amount: template.amount,
            content: template.content,
            note: template.note,
            userId: template.userId,
          }),
        ),
      )
      hubRecurring = await prisma.recurringTemplate.findMany({
        where: { id: { in: recurringTemplates.map((row) => row.id) } },
        orderBy: [{ nextDueDate: 'asc' }, { createdAt: 'desc' }],
        include: {
          ...categoryNameSelect,
          pool: { select: { name: true } },
          instances: {
            where: { status: 'OPEN' },
            orderBy: { dueDate: 'asc' },
            take: 1,
          },
        },
      })
    }
  }

  return {
    ...empty,
    records: records.map((record) => ({
      id: record.id,
      type: record.type,
      status: record.status,
      date: record.date.toISOString(),
      content: record.content,
      note: record.note,
      amount: record.amount,
      categoryPath: categoryPathLabel(record),
      userName: record.user?.roleName ?? null,
    })),
    contracts: contracts.map((contract) => ({
      id: contract.id,
      title: contract.title,
      type: contract.type,
      effectiveDate: contract.effectiveDate.toISOString(),
      expiryDate: contract.expiryDate.toISOString(),
      amount: contract.amount,
      categoryPath: categoryPathLabel(contract),
      poolName: contract.pool?.name ?? null,
    })),
    activities: activities.map((activity) => ({
      id: activity.id,
      title: activity.title,
      content: activity.content,
      eventDate: activity.eventDate.toISOString(),
      visibility: activity.visibility,
      categoryPath: categoryPathLabel(activity),
      userName: activity.user?.roleName ?? null,
    })),
    documents: documents.map((doc) => ({
      id: doc.id,
      title: doc.title,
      docKind: doc.docKind as DocumentKindValue,
      categoryId: doc.categoryId,
      categoryName: doc.category?.name ?? null,
      fileUrl: doc.fileUrl,
      size: doc.size,
      note: doc.note,
      effectiveTo: doc.effectiveTo ? doc.effectiveTo.toISOString() : null,
      uploaderName: doc.uploader?.roleName ?? null,
      createdAt: doc.createdAt.toISOString(),
    })),
    contacts: contacts.map((row) => ({
      id: row.id,
      name: row.name,
      org: row.org,
      roleKind: (isContactRoleKind(row.roleKind) ? row.roleKind : 'OTHER') as ContactRoleKindValue,
      phone: row.phone,
      email: row.email,
      note: row.note,
      categoryId: row.categoryId,
      categoryName: row.category?.name ?? null,
      contractId: row.contractId,
      creatorName: row.creator?.roleName ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
    recurring: hubRecurring.map((row) => {
      const open = row.instances[0]
      return {
        id: row.id,
        type: row.type,
        title: row.title,
        content: open?.content ?? row.content,
        note: open?.note ?? row.note,
        amount: row.amount,
        intervalMonths: row.intervalMonths,
        nextDueDate: row.nextDueDate.toISOString(),
        reminderDays: row.reminderDays,
        categoryPath: categoryPathLabel(row),
        poolName: row.pool?.name ?? null,
        openInstanceId: open?.id ?? null,
        openAmount: open?.amount ?? null,
      }
    }),
  }
}

function revalidateEntityHubPaths(mergedIds: string[]) {
  revalidatePath('/entities')
  for (const id of mergedIds) {
    revalidatePath(`/entities/${id}`)
  }
}

async function ensureHubOpenInstance(template: {
  id: string
  nextDueDate: Date
  amount: number
  content: string | null
  note: string | null
  userId: string
}) {
  const dueDate = new Date(
    template.nextDueDate.getFullYear(),
    template.nextDueDate.getMonth(),
    template.nextDueDate.getDate(),
  )
  const existing = await prisma.recurringInstance.findUnique({
    where: {
      templateId_dueDate: {
        templateId: template.id,
        dueDate,
      },
    },
  })
  if (existing) return existing
  return prisma.recurringInstance.create({
    data: {
      templateId: template.id,
      userId: template.userId,
      dueDate,
      amount: template.amount,
      content: template.content,
      note: template.note,
      status: 'OPEN',
    },
  })
}

export async function createEntityHubRecord(
  entityCategoryId: string,
  data: {
    type: 'INCOME' | 'EXPENSE'
    date: string
    amount: number
    content?: string
    note?: string
    poolId: string
    attachments?: HubAttachmentPayload[]
    initialMemo?: string
  },
) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) throw new Error(t('notLoggedIn'))
    if (!hasPublicLedgerAccess(session)) throw new Error(t('unauthorized'))
    if (!data.poolId?.trim()) throw new Error(t('selectPoolRequired'))
    if (!Number.isFinite(data.amount) || data.amount === 0) {
      throw new Error(t('fillRequiredFields'))
    }

    const date = new Date(data.date)
    if (Number.isNaN(date.getTime())) throw new Error(t('fillRequiredFields'))

    const fields = await resolveEntityCategoryFields(entityCategoryId, data.type)
    if (!fields) throw new Error(t('entityCategoryInvalid'))

    const signedAmount =
      data.type === 'EXPENSE' ? -Math.abs(data.amount) : Math.abs(data.amount)

    const result = await createRecord({
      type: data.type,
      date,
      amount: signedAmount,
      content: data.content?.trim() || undefined,
      note: data.note?.trim() || undefined,
      poolId: data.poolId,
      categoryId: fields.categoryId,
      subCategoryId: fields.subCategoryId,
      thirdCategoryId: fields.thirdCategoryId,
      attachments: data.attachments,
      initialMemo: data.initialMemo?.trim() || undefined,
    })

    if (!result.success) {
      return { success: false as const, error: result.error || t('saveFailed') }
    }

    revalidateEntityHubPaths(fields.mergedIds)
    return { success: true as const }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}

export async function createEntityHubContract(
  entityCategoryId: string,
  data: {
    title: string
    type: 'INCOME' | 'EXPENSE'
    effectiveDate: string
    expiryDate: string
    reminderDays: number
    amount: number
    content?: string
    note?: string
    poolId?: string
    attachments?: HubAttachmentPayload[]
    initialMemo?: string
  },
) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) throw new Error(t('notLoggedIn'))
    if (!session.isAdmin) throw new Error(t('unauthorized'))
    if (!data.title?.trim()) throw new Error(t('fillRequiredFields'))
    if (!Number.isFinite(data.amount)) throw new Error(t('fillRequiredFields'))
    if (!Number.isFinite(data.reminderDays) || data.reminderDays < 0) {
      throw new Error(t('fillRequiredFields'))
    }

    const effectiveDate = new Date(data.effectiveDate)
    const expiryDate = new Date(data.expiryDate)
    if (Number.isNaN(effectiveDate.getTime()) || Number.isNaN(expiryDate.getTime())) {
      throw new Error(t('fillRequiredFields'))
    }

    const fields = await resolveEntityCategoryFields(entityCategoryId, data.type)
    if (!fields) throw new Error(t('entityCategoryInvalid'))

    const signedAmount =
      data.type === 'EXPENSE' ? -Math.abs(data.amount) : Math.abs(data.amount)

    const [first, ...rest] = data.attachments || []
    const result = await createContract({
      title: data.title.trim(),
      type: data.type,
      effectiveDate,
      expiryDate,
      reminderDays: data.reminderDays,
      amount: signedAmount,
      content: data.content?.trim() || undefined,
      note: data.note?.trim() || undefined,
      poolId: data.poolId || undefined,
      categoryId: fields.categoryId,
      subCategoryId: fields.subCategoryId,
      thirdCategoryId: fields.thirdCategoryId,
      attachment: first
        ? { url: first.url, size: first.size, note: first.note }
        : undefined,
      attachments: rest.length
        ? rest.map((page) => ({ url: page.url, size: page.size, note: page.note }))
        : undefined,
      initialMemo: data.initialMemo?.trim() || undefined,
    })

    if (!result.success) {
      return { success: false as const, error: result.error || t('saveFailed') }
    }

    revalidateEntityHubPaths(fields.mergedIds)
    return { success: true as const }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}

export async function createEntityHubActivity(
  entityCategoryId: string,
  data: {
    title: string
    content?: string
    note?: string
    eventDate: string
    reminderDays: number
    visibility: 'PUBLIC' | 'PRIVATE'
    attachments?: HubAttachmentPayload[]
    initialMemo?: string
  },
) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) throw new Error(t('notLoggedIn'))
    if (!data.title?.trim()) throw new Error(t('fillRequiredFields'))
    if (!Number.isFinite(data.reminderDays) || data.reminderDays < 0) {
      throw new Error(t('fillRequiredFields'))
    }

    const eventDate = new Date(data.eventDate)
    if (Number.isNaN(eventDate.getTime())) throw new Error(t('fillRequiredFields'))

    const fields = await resolveEntityCategoryFields(entityCategoryId)
    if (!fields) throw new Error(t('entityCategoryInvalid'))

    const result = await createActivity({
      title: data.title.trim(),
      content: data.content?.trim() || undefined,
      note: data.note?.trim() || undefined,
      eventDate,
      reminderDays: data.reminderDays,
      visibility: data.visibility,
      categoryId: fields.categoryId,
      subCategoryId: fields.subCategoryId,
      thirdCategoryId: fields.thirdCategoryId,
      attachments: data.attachments?.map((item) => ({
        url: item.url,
        size: item.size,
        note: item.note,
      })),
      initialMemo: data.initialMemo?.trim() || undefined,
    })

    if (!result.success) {
      return { success: false as const, error: result.error || t('saveFailed') }
    }

    revalidateEntityHubPaths(fields.mergedIds)
    return { success: true as const }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}

export async function createEntityHubRecurring(
  entityCategoryId: string,
  data: {
    type: 'INCOME' | 'EXPENSE'
    title: string
    content?: string
    note?: string
    amount: number
    intervalMonths: number
    nextDueDate: string
    reminderDays?: number
    poolId: string
    attachments?: HubAttachmentPayload[]
  },
) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) throw new Error(t('notLoggedIn'))
    if (!hasPublicLedgerAccess(session)) throw new Error(t('unauthorized'))

    const flags = await getPluginFlags()
    if (!flags.recurring) throw new Error(t('pluginDisabled'))

    if (!data.title?.trim()) throw new Error(t('fillRequiredFields'))
    if (!data.poolId?.trim()) throw new Error(t('selectPoolRequired'))
    if (!Number.isFinite(data.amount) || data.amount === 0) {
      throw new Error(t('fillRequiredFields'))
    }

    const fields = await resolveEntityCategoryFields(entityCategoryId, data.type)
    if (!fields) throw new Error(t('entityCategoryInvalid'))

    const result = await createRecurringTemplate({
      type: data.type,
      title: data.title.trim(),
      content: data.content?.trim() || undefined,
      note: data.note?.trim() || undefined,
      amount: Math.abs(data.amount),
      intervalMonths: Math.max(1, Math.floor(data.intervalMonths || 1)),
      nextDueDate: data.nextDueDate,
      reminderDays: data.reminderDays ?? 15,
      poolId: data.poolId,
      categoryId: fields.categoryId,
      subCategoryId: fields.subCategoryId,
      thirdCategoryId: fields.thirdCategoryId,
      attachments: data.attachments?.map((item) => ({
        url: item.url,
        size: item.size,
        note: item.note,
      })),
    })

    if (!result.success) {
      return { success: false as const, error: result.error || t('saveFailed') }
    }

    revalidateEntityHubPaths(fields.mergedIds)
    return { success: true as const }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}

/** Convert open recurring period → public ledger; stay on Hub after refresh. */
export async function convertEntityHubRecurring(
  entityCategoryId: string,
  data: {
    instanceId: string
    amount?: number
    content?: string
    note?: string
    date?: string
    attachments?: HubAttachmentPayload[]
    initialMemo?: string
  },
) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) throw new Error(t('notLoggedIn'))
    if (!hasPublicLedgerAccess(session)) throw new Error(t('unauthorized'))

    const flags = await getPluginFlags()
    if (!flags.recurring) throw new Error(t('pluginDisabled'))

    const mergeGroup = await getEntityMergeGroup(entityCategoryId)
    if (!mergeGroup) throw new Error(t('entityCategoryInvalid'))

    const result = await convertRecurringInstanceToRecord({
      instanceId: data.instanceId,
      amount: data.amount,
      content: data.content,
      note: data.note,
      date: data.date,
      attachments: data.attachments,
      initialMemo: data.initialMemo?.trim() || undefined,
    })

    if (!result.success) {
      return { success: false as const, error: result.error || t('saveFailed') }
    }

    revalidateEntityHubPaths(mergeGroup.mergedIds)
    revalidatePath('/')
    return { success: true as const }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}
