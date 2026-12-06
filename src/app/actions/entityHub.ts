'use server'

import prisma from '@/lib/prisma'
import { getSession } from './auth'
import { hasPublicLedgerAccess } from '@/lib/access'
import { isEntityNodeRole, type CategoryNodeRole } from '@/lib/categoryNodeRole'
import { categorySubtreeWhere, getCategorySubtreeIds } from '@/lib/categorySubtree'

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

export type EntityHubAggregates = {
  rootCategoryId: string
  subtreeCount: number
  records: EntityHubRecordItem[]
  contracts: EntityHubContractItem[]
  activities: EntityHubActivityItem[]
  canViewRecords: boolean
  canViewContracts: boolean
  canViewActivities: boolean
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

  const subtreeIds = await getCategorySubtreeIds(categoryId)
  const taggedInSubtree = categorySubtreeWhere(subtreeIds)

  const canViewRecords = hasPublicLedgerAccess(session)
  const canViewContracts = Boolean(session.isAdmin)
  const canViewActivities = true

  const empty: EntityHubAggregates = {
    rootCategoryId: categoryId,
    subtreeCount: subtreeIds.length,
    records: [],
    contracts: [],
    activities: [],
    canViewRecords,
    canViewContracts,
    canViewActivities,
  }

  const [records, contracts, activities] = await Promise.all([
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
  }
}
