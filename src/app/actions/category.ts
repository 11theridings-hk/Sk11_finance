'use server'

import prisma from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { getSession } from './auth'
import { getCurrentLocale } from '@/lib/locale'
import { createTranslator } from '@/lib/i18n'
import {
  ENTITY_NODE_ROLES,
  isAssetNodeRole,
  isEntityNodeRole,
  isEquipmentHostRole,
  isOwnerNodeRole,
  normalizeCategoryNodeRole,
  type CategoryNodeRole,
} from '@/lib/categoryNodeRole'
import {
  entityMergeKey,
  groupEntitiesByNameRole,
  pickCanonicalEntityId,
} from '@/lib/entityMerge'

async function checkAdmin() {
  const session = await getSession()
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  if (!session || !session.isAdmin) {
    throw new Error(t('unauthorized'))
  }
}

async function getCategoryDepth(categoryId: string) {
  let depth = 0
  let current = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { parentId: true }
  })

  while (current?.parentId) {
    depth += 1
    current = await prisma.category.findUnique({
      where: { id: current.parentId },
      select: { parentId: true }
    })
  }

  return depth
}

async function validateNodeRolePlacement(
  nodeRole: CategoryNodeRole,
  parentId: string | null | undefined,
  t: ReturnType<typeof createTranslator>,
) {
  const needsHostCheck = isAssetNodeRole(nodeRole) || nodeRole === 'EQUIPMENT'
  if (!needsHostCheck || !parentId) {
    return { ok: true as const }
  }

  const parent = await prisma.category.findUnique({
    where: { id: parentId },
    select: { id: true, nodeRole: true, name: true },
  })
  if (!parent) {
    return { ok: false as const, error: t('recordNotFound') }
  }

  const parentRole = parent.nodeRole as CategoryNodeRole
  if (nodeRole === 'EQUIPMENT') {
    if (!isEquipmentHostRole(parentRole)) {
      return { ok: false as const, error: t('equipmentMustUnderHost') }
    }
    return { ok: true as const }
  }

  if (!isOwnerNodeRole(parentRole)) {
    return { ok: false as const, error: t('assetMustUnderCompany') }
  }
  return { ok: true as const }
}

function revalidateCategoryPaths() {
  revalidatePath('/admin')
  revalidatePath('/')
  revalidatePath('/contracts')
  revalidatePath('/activities')
  revalidatePath('/report')
  revalidatePath('/entities')
}

// 获取所有分类（包含最多三级结构）
export async function getCategories() {
  return await prisma.category.findMany({
    where: { parentId: null },
    include: {
      children: {
        include: {
          children: true
        }
      }
    },
    orderBy: { createdAt: 'asc' }
  })
}

// 获取平面分类列表
export async function getFlatCategories() {
  return await prisma.category.findMany({
    orderBy: { createdAt: 'asc' }
  })
}

/** 實體一覽：COMPANY／PERSON／PROPERTY／EQUIPMENT／VEHICLE／YACHT（同名＋角色自動合併） */
export async function getEntityCategories() {
  const entities = await prisma.category.findMany({
    where: {
      nodeRole: { in: [...ENTITY_NODE_ROLES] },
    },
    include: {
      parent: {
        select: { id: true, name: true, nodeRole: true, parentId: true },
      },
    },
    orderBy: [{ nodeRole: 'asc' }, { createdAt: 'asc' }],
  })

  const groups = groupEntitiesByNameRole(
    entities.map((entity) => ({
      ...entity,
      nodeRole: entity.nodeRole as CategoryNodeRole,
    })),
  )

  const deduped = groups.map((group) => {
    const canonical =
      group.items.find((item) => item.id === group.canonicalId) ?? group.items[0]
    const pathParts: string[] = []
    if (canonical.parent?.name) {
      pathParts.push(canonical.parent.name)
    }
    pathParts.push(canonical.name)
    return {
      id: canonical.id,
      name: canonical.name,
      nodeRole: canonical.nodeRole,
      parentId: canonical.parentId,
      pathLabel: pathParts.join(' › '),
      mergedCategoryIds: group.mergedIds,
      parent: canonical.parent
        ? {
            id: canonical.parent.id,
            name: canonical.parent.name,
            nodeRole: canonical.parent.nodeRole as CategoryNodeRole,
          }
        : null,
    }
  })

  return deduped.sort((a, b) => {
    if (a.nodeRole !== b.nodeRole) return a.nodeRole.localeCompare(b.nodeRole)
    return a.name.localeCompare(b.name, 'zh-HK')
  })
}

/** Resolve merge peers that share the same display name + nodeRole as this entity. */
export async function getEntityMergeGroup(
  categoryId: string,
): Promise<{ canonicalId: string; mergedIds: string[] } | null> {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, name: true, nodeRole: true, createdAt: true },
  })
  if (!category || !isEntityNodeRole(category.nodeRole as CategoryNodeRole)) {
    return null
  }

  const peers = await prisma.category.findMany({
    where: {
      nodeRole: category.nodeRole,
    },
    select: { id: true, name: true, nodeRole: true, createdAt: true },
  })

  const key = entityMergeKey(category.name, category.nodeRole)
  const matched = peers.filter(
    (peer) => entityMergeKey(peer.name, peer.nodeRole) === key,
  )
  if (matched.length === 0) {
    return { canonicalId: category.id, mergedIds: [category.id] }
  }

  const group = groupEntitiesByNameRole(
    matched.map((peer) => ({
      ...peer,
      nodeRole: peer.nodeRole as CategoryNodeRole,
    })),
  )[0]

  return {
    canonicalId: group?.canonicalId ?? category.id,
    mergedIds: group?.mergedIds ?? [category.id],
  }
}

export type EntityCategoryTagFields = {
  categoryId: string
  subCategoryId?: string
  thirdCategoryId?: string
  /** Leaf entity category id actually tagged (type-matched peer when available). */
  taggedCategoryId: string
  mergedIds: string[]
}

/**
 * Map an entity Hub node onto Record/Contract/Activity L1–L3 category fields.
 * Prefers a merge peer whose `type` matches `preferredType` (income/expense trees).
 */
export async function resolveEntityCategoryFields(
  entityCategoryId: string,
  preferredType?: 'INCOME' | 'EXPENSE',
): Promise<EntityCategoryTagFields | null> {
  const mergeGroup = await getEntityMergeGroup(entityCategoryId)
  if (!mergeGroup) return null

  const peers = await prisma.category.findMany({
    where: { id: { in: mergeGroup.mergedIds } },
    select: { id: true, type: true, parentId: true, createdAt: true },
  })
  if (peers.length === 0) return null

  let chosen =
    peers.find((peer) => peer.id === mergeGroup.canonicalId) ?? peers[0]
  if (preferredType) {
    const typed = peers.find((peer) => peer.type === preferredType)
    if (typed) chosen = typed
  }

  const chain: string[] = []
  let current: string | null = chosen.id
  while (current && chain.length < 12) {
    chain.unshift(current)
    const parentRow: { parentId: string | null } | null =
      await prisma.category.findUnique({
        where: { id: current },
        select: { parentId: true },
      })
    current = parentRow?.parentId ?? null
  }

  // Record/Contract/Activity only store three levels — keep the deepest three.
  const levels = chain.slice(-3)
  return {
    categoryId: levels[0],
    subCategoryId: levels[1],
    thirdCategoryId: levels[2],
    taggedCategoryId: chosen.id,
    mergedIds: mergeGroup.mergedIds,
  }
}

export async function getEntityCategoryById(categoryId: string) {
  const seed = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, name: true, nodeRole: true, createdAt: true },
  })

  if (!seed || !isEntityNodeRole(seed.nodeRole as CategoryNodeRole)) {
    return null
  }

  const peers = await prisma.category.findMany({
    where: { nodeRole: seed.nodeRole },
    select: { id: true, name: true, nodeRole: true, createdAt: true },
  })
  const key = entityMergeKey(seed.name, seed.nodeRole)
  const matched = peers.filter(
    (peer) => entityMergeKey(peer.name, peer.nodeRole) === key,
  )
  const mergedIds = matched.map((peer) => peer.id)
  const canonicalId = pickCanonicalEntityId(matched)

  const [canonical, peerChildren] = await Promise.all([
    prisma.category.findUnique({
      where: { id: canonicalId },
      include: {
        parent: {
          select: { id: true, name: true, nodeRole: true },
        },
      },
    }),
    prisma.category.findMany({
      where: {
        parentId: { in: mergedIds },
        nodeRole: { in: [...ENTITY_NODE_ROLES] },
      },
      select: { id: true, name: true, nodeRole: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  if (!canonical || !isEntityNodeRole(canonical.nodeRole as CategoryNodeRole)) {
    return null
  }

  const childGroups = groupEntitiesByNameRole(
    peerChildren.map((child) => ({
      ...child,
      nodeRole: child.nodeRole as CategoryNodeRole,
    })),
  )
  const childEntities = childGroups
    .map((group) => {
      const child =
        group.items.find((item) => item.id === group.canonicalId) ?? group.items[0]
      return {
        id: child.id,
        name: child.name,
        nodeRole: child.nodeRole,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-HK'))

  const pathParts: string[] = []
  if (canonical.parent?.name) pathParts.push(canonical.parent.name)
  pathParts.push(canonical.name)

  return {
    id: canonical.id,
    name: canonical.name,
    nodeRole: canonical.nodeRole as CategoryNodeRole,
    parentId: canonical.parentId,
    pathLabel: pathParts.join(' › '),
    mergedCategoryIds: [...mergedIds].sort((a, b) => a.localeCompare(b)),
    parent: canonical.parent
      ? {
          id: canonical.parent.id,
          name: canonical.parent.name,
          nodeRole: canonical.parent.nodeRole as CategoryNodeRole,
        }
      : null,
    childEntities,
  }
}

// 确保存在“未分类”
async function ensureUncategorized(type: 'INCOME' | 'EXPENSE' = 'EXPENSE') {
  let uncategorized = await prisma.category.findFirst({
    where: { name: '未分类', parentId: null, type }
  })
  if (!uncategorized) {
    uncategorized = await prisma.category.create({
      data: { name: '未分类', type, nodeRole: 'LEDGER' }
    })
  }
  return uncategorized
}

// 创建分类
export async function createCategory(
  name: string,
  parentId?: string,
  type: 'INCOME' | 'EXPENSE' = 'EXPENSE',
  nodeRoleInput?: string,
) {
  try {
    const locale = await getCurrentLocale()
    const t = createTranslator(locale)
    await checkAdmin()

    const nodeRole = normalizeCategoryNodeRole(nodeRoleInput)
    
    let finalType = type
    if (parentId) {
      const parent = await prisma.category.findUnique({ where: { id: parentId } })
      if (parent) {
        finalType = parent.type as 'INCOME' | 'EXPENSE'
      }

      const depth = await getCategoryDepth(parentId)
      if (depth >= 2) {
        return { success: false, error: t('categoryLevelLimitReached') }
      }
    }

    const placement = await validateNodeRolePlacement(nodeRole, parentId || null, t)
    if (!placement.ok) {
      return { success: false, error: placement.error }
    }

    const category = await prisma.category.create({
      data: {
        name,
        parentId: parentId || null,
        type: finalType,
        nodeRole,
      }
    })
    revalidateCategoryPaths()
    if (isEntityNodeRole(nodeRole)) {
      revalidatePath(`/entities/${category.id}`)
    }
    return { success: true, category }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

// 修改分类
export async function updateCategory(
  id: string,
  name: string,
  type?: 'INCOME' | 'EXPENSE',
  nodeRoleInput?: string,
) {
  try {
    const locale = await getCurrentLocale()
    const t = createTranslator(locale)
    await checkAdmin()

    const existing = await prisma.category.findUnique({
      where: { id },
      select: { id: true, parentId: true, nodeRole: true },
    })
    if (!existing) {
      return { success: false, error: t('recordNotFound') }
    }

    const data: {
      name: string
      type?: string
      nodeRole?: CategoryNodeRole
    } = { name }
    if (type) data.type = type

    if (nodeRoleInput !== undefined) {
      const nodeRole = normalizeCategoryNodeRole(nodeRoleInput)
      const placement = await validateNodeRolePlacement(nodeRole, existing.parentId, t)
      if (!placement.ok) {
        return { success: false, error: placement.error }
      }
      data.nodeRole = nodeRole
    }
    
    const category = await prisma.category.update({
      where: { id },
      data
    })
    revalidateCategoryPaths()
    revalidatePath(`/entities/${id}`)
    return { success: true, category }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

// 删除分类
export async function deleteCategory(id: string) {
  try {
    const locale = await getCurrentLocale()
    const t = createTranslator(locale)
    await checkAdmin()
    const category = await prisma.category.findUnique({
      where: { id },
      select: { id: true, name: true, type: true, parentId: true }
    })

    if (!category) {
      return { success: false, error: t('recordNotFound') }
    }

    const uncategorized = await ensureUncategorized(category.type as 'INCOME' | 'EXPENSE')
    
    if (category.name === '未分类' && category.parentId === null) {
      return { success: false, error: t('deleteDefaultUncategorized') }
    }

    const childUpdateParentId = category.parentId || null

    // 将关联该分类的记录与合约转入“未分类”或清空较深层级
    await prisma.$transaction([
      prisma.category.updateMany({
        where: { parentId: id },
        data: { parentId: childUpdateParentId }
      }),
      prisma.record.updateMany({
        where: { categoryId: id },
        data: { categoryId: uncategorized.id, subCategoryId: null, thirdCategoryId: null }
      }),
      prisma.record.updateMany({
        where: { subCategoryId: id },
        data: { subCategoryId: null, thirdCategoryId: null }
      }),
      prisma.record.updateMany({
        where: { thirdCategoryId: id },
        data: { thirdCategoryId: null }
      }),
      prisma.contract.updateMany({
        where: { categoryId: id },
        data: { categoryId: uncategorized.id, subCategoryId: null, thirdCategoryId: null }
      }),
      prisma.contract.updateMany({
        where: { subCategoryId: id },
        data: { subCategoryId: null, thirdCategoryId: null }
      }),
      prisma.contract.updateMany({
        where: { thirdCategoryId: id },
        data: { thirdCategoryId: null }
      }),
      prisma.category.delete({
        where: { id }
      })
    ])

    revalidateCategoryPaths()
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}
