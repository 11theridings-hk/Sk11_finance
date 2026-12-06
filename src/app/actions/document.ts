'use server'

import { revalidatePath } from 'next/cache'
import prisma from '@/lib/prisma'
import { getCurrentLocale } from '@/lib/locale'
import { createTranslator } from '@/lib/i18n'
import { hasPublicLedgerAccess, type SessionLike } from '@/lib/access'
import { isAllowedStoredFileUrl } from '@/lib/image'
import { isEntityNodeRole, type CategoryNodeRole } from '@/lib/categoryNodeRole'
import { getCategorySubtreeIds } from '@/lib/categorySubtree'
import { getSession } from './auth'

export const DOCUMENT_KINDS = [
  'AUDIT',
  'GOV',
  'ADMIN',
  'LICENSE',
  'CONTRACT_COPY',
  'OTHER',
] as const

export type DocumentKindValue = (typeof DOCUMENT_KINDS)[number]

/** Sensitive kinds: admin-only view (aligned with contracts / compliance material). */
export const ADMIN_ONLY_DOCUMENT_KINDS = [
  'AUDIT',
  'GOV',
  'LICENSE',
  'CONTRACT_COPY',
] as const satisfies readonly DocumentKindValue[]

/** Non-sensitive kinds visible to public-ledger members (not NONE). */
export const MEMBER_VISIBLE_DOCUMENT_KINDS = [
  'ADMIN',
  'OTHER',
] as const satisfies readonly DocumentKindValue[]

const MAX_DOCUMENT_BYTES = 2_500_000

export type EntityHubDocumentItem = {
  id: string
  title: string | null
  docKind: DocumentKindValue
  categoryId: string
  categoryName: string | null
  fileUrl: string
  size: number
  note: string | null
  effectiveTo: string | null
  uploaderName: string | null
  createdAt: string
}

export function isDocumentKind(value: string): value is DocumentKindValue {
  return (DOCUMENT_KINDS as readonly string[]).includes(value)
}

export function canViewEntityDocuments(session: SessionLike | null | undefined) {
  return Boolean(session?.isAdmin || hasPublicLedgerAccess(session))
}

export function canUploadEntityDocuments(session: SessionLike | null | undefined) {
  return Boolean(session?.isAdmin)
}

export function canDeleteEntityDocuments(session: SessionLike | null | undefined) {
  return Boolean(session?.isAdmin)
}

function documentKindWhereForSession(session: SessionLike) {
  if (session.isAdmin) return {}
  return { docKind: { in: [...MEMBER_VISIBLE_DOCUMENT_KINDS] } }
}

function mapDocument(row: {
  id: string
  title: string | null
  docKind: string
  categoryId: string
  fileUrl: string
  size: number
  note: string | null
  effectiveTo: Date | null
  createdAt: Date
  category?: { name: string } | null
  uploader?: { roleName: string | null } | null
}): EntityHubDocumentItem {
  return {
    id: row.id,
    title: row.title,
    docKind: (isDocumentKind(row.docKind) ? row.docKind : 'OTHER') as DocumentKindValue,
    categoryId: row.categoryId,
    categoryName: row.category?.name ?? null,
    fileUrl: row.fileUrl,
    size: row.size,
    note: row.note,
    effectiveTo: row.effectiveTo ? row.effectiveTo.toISOString() : null,
    uploaderName: row.uploader?.roleName ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listDocumentsForEntity(
  categoryId: string,
  options?: { docKind?: string | null; limit?: number },
): Promise<EntityHubDocumentItem[]> {
  const session = await getSession()
  if (!session || !canViewEntityDocuments(session)) return []

  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, nodeRole: true },
  })
  if (!category || !isEntityNodeRole(category.nodeRole as CategoryNodeRole)) {
    return []
  }

  const subtreeIds = await getCategorySubtreeIds(categoryId)
  const requestedKind =
    options?.docKind && isDocumentKind(options.docKind) ? options.docKind : undefined

  // Non-admins may only request member-visible kinds.
  if (
    requestedKind &&
    !session.isAdmin &&
    !(MEMBER_VISIBLE_DOCUMENT_KINDS as readonly string[]).includes(requestedKind)
  ) {
    return []
  }

  const limit = Math.min(Math.max(options?.limit ?? 100, 1), 200)

  const rows = await prisma.document.findMany({
    where: {
      categoryId: { in: subtreeIds },
      ...documentKindWhereForSession(session),
      ...(requestedKind ? { docKind: requestedKind } : {}),
    },
    orderBy: [{ createdAt: 'desc' }],
    take: limit,
    include: {
      category: { select: { name: true } },
      uploader: { select: { roleName: true } },
    },
  })

  return rows.map(mapDocument)
}

export async function createDocument(data: {
  categoryId: string
  title?: string | null
  docKind?: string
  note?: string | null
  effectiveTo?: string | null
  contractId?: string | null
  file: { url: string; size: number; note?: string | null }
}) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) {
      throw new Error(t('notLoggedIn'))
    }
    if (!canUploadEntityDocuments(session)) {
      throw new Error(t('unauthorized'))
    }

    if (!data.file?.url || !Number.isFinite(data.file.size) || data.file.size <= 0) {
      throw new Error(t('documentFileRequired'))
    }
    if (data.file.size > MAX_DOCUMENT_BYTES) {
      throw new Error(t('documentFileInvalid'))
    }
    if (!isAllowedStoredFileUrl(data.file.url)) {
      throw new Error(t('documentFileInvalid'))
    }

    const category = await prisma.category.findUnique({
      where: { id: data.categoryId },
      select: { id: true, nodeRole: true },
    })
    if (!category || !isEntityNodeRole(category.nodeRole as CategoryNodeRole)) {
      throw new Error(t('documentCategoryInvalid'))
    }

    const docKind = data.docKind && isDocumentKind(data.docKind) ? data.docKind : 'OTHER'
    const title = data.title?.trim() || null
    const note = data.note?.trim() || data.file.note?.trim() || null
    const effectiveTo = data.effectiveTo ? new Date(data.effectiveTo) : null
    if (effectiveTo && Number.isNaN(effectiveTo.getTime())) {
      throw new Error(t('saveFailed'))
    }

    if (data.contractId) {
      const contract = await prisma.contract.findUnique({
        where: { id: data.contractId },
        select: { id: true },
      })
      if (!contract) {
        throw new Error(t('recordNotFound'))
      }
    }

    const created = await prisma.document.create({
      data: {
        title,
        docKind,
        categoryId: data.categoryId,
        fileUrl: data.file.url,
        size: Math.round(data.file.size),
        note,
        effectiveTo,
        contractId: data.contractId || null,
        uploaderId: session.userId,
      },
      include: {
        category: { select: { name: true } },
        uploader: { select: { roleName: true } },
      },
    })

    revalidatePath(`/entities/${data.categoryId}`)
    revalidatePath('/entities')

    return { success: true as const, document: mapDocument(created) }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}

export async function deleteDocument(documentId: string) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) {
      throw new Error(t('notLoggedIn'))
    }
    if (!canDeleteEntityDocuments(session)) {
      throw new Error(t('unauthorized'))
    }

    const existing = await prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true, categoryId: true },
    })
    if (!existing) {
      throw new Error(t('recordNotFound'))
    }

    await prisma.document.delete({ where: { id: documentId } })

    revalidatePath(`/entities/${existing.categoryId}`)
    revalidatePath('/entities')

    return { success: true as const }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}
