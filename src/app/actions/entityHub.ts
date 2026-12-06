'use server'

import prisma from '@/lib/prisma'
import { getSession } from './auth'
import { hasPublicLedgerAccess } from '@/lib/access'
import { isEntityNodeRole, type CategoryNodeRole } from '@/lib/categoryNodeRole'
import {
  categorySubtreeWhere,
  getMergedCategorySubtreeIds,
} from '@/lib/categorySubtree'
import { getEntityMergeGroup } from './category'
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
  canViewRecords: boolean
  canViewContracts: boolean
  canViewActivities: boolean
  canViewDocuments: boolean
  canUploadDocuments: boolean
  canDeleteDocuments: boolean
  canViewContacts: boolean
  canWriteContacts: boolean
  canDeleteContacts: boolean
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

  const canViewRecords = hasPublicLedgerAccess(session)
  const canViewContracts = Boolean(session.isAdmin)
  const canViewActivities = true
  const canViewDocuments = canViewEntityDocuments(session)
  const canUploadDocuments = canUploadEntityDocuments(session)
  const canDeleteDocuments = canDeleteEntityDocuments(session)
  const canViewContacts = canViewEntityContacts(session)
  const canWriteContacts = canWriteEntityContacts(session)
  const canDeleteContacts = canDeleteEntityContacts(session)

  const empty: EntityHubAggregates = {
    rootCategoryId: canonicalId,
    mergedCategoryIds,
    subtreeCount: subtreeIds.length,
    records: [],
    contracts: [],
    activities: [],
    documents: [],
    contacts: [],
    canViewRecords,
    canViewContracts,
    canViewActivities,
    canViewDocuments,
    canUploadDocuments,
    canDeleteDocuments,
    canViewContacts,
    canWriteContacts,
    canDeleteContacts,
  }

  const [records, contracts, activities, documents, contacts] = await Promise.all([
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
  ])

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
  }
}
