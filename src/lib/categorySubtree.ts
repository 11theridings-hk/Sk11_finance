import prisma from '@/lib/prisma'

/**
 * Collect the category id and all descendant ids (BFS).
 * Taxonomy is typically ≤3 levels, but this stays correct if depth grows.
 */
export async function getCategorySubtreeIds(rootId: string): Promise<string[]> {
  const ids: string[] = [rootId]
  let frontier = [rootId]

  while (frontier.length > 0) {
    const children = await prisma.category.findMany({
      where: { parentId: { in: frontier } },
      select: { id: true },
    })
    frontier = children.map((child) => child.id).filter((id) => !ids.includes(id))
    ids.push(...frontier)
  }

  return ids
}

/** Match Record / Contract / Activity tagged at any level within a category subtree. */
export function categorySubtreeWhere(subtreeIds: string[]) {
  return {
    OR: [
      { categoryId: { in: subtreeIds } },
      { subCategoryId: { in: subtreeIds } },
      { thirdCategoryId: { in: subtreeIds } },
    ],
  }
}
