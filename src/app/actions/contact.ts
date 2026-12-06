'use server'

import { revalidatePath } from 'next/cache'
import prisma from '@/lib/prisma'
import { getCurrentLocale } from '@/lib/locale'
import { createTranslator } from '@/lib/i18n'
import { isEntityNodeRole, type CategoryNodeRole } from '@/lib/categoryNodeRole'
import { getCategorySubtreeIds } from '@/lib/categorySubtree'
import {
  canDeleteEntityContacts,
  canViewEntityContacts,
  canWriteEntityContacts,
  isContactRoleKind,
  type ContactRoleKindValue,
  type EntityHubContactItem,
} from '@/lib/entityContact'
import { getSession } from './auth'

const MAX_NAME_LEN = 200
const MAX_ORG_LEN = 200
const MAX_PHONE_LEN = 80
const MAX_EMAIL_LEN = 200
const MAX_NOTE_LEN = 2000

function mapContact(row: {
  id: string
  name: string
  org: string | null
  roleKind: string
  phone: string | null
  email: string | null
  note: string | null
  categoryId: string
  contractId: string | null
  createdAt: Date
  updatedAt: Date
  category?: { name: string } | null
  creator?: { roleName: string | null } | null
}): EntityHubContactItem {
  return {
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
  }
}

function trimOrNull(value: string | null | undefined, maxLen: number) {
  const trimmed = value?.trim() || ''
  if (!trimmed) return null
  return trimmed.slice(0, maxLen)
}

function normalizeEmail(value: string | null | undefined) {
  const email = trimOrNull(value, MAX_EMAIL_LEN)
  if (!email) return null
  // Lightweight sanity check — not full RFC validation.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return undefined
  }
  return email
}

async function assertEntityCategory(categoryId: string, t: ReturnType<typeof createTranslator>) {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, nodeRole: true },
  })
  if (!category || !isEntityNodeRole(category.nodeRole as CategoryNodeRole)) {
    throw new Error(t('contactCategoryInvalid'))
  }
  return category
}

export async function listContactsForEntity(
  categoryId: string,
  options?: { roleKind?: string | null; limit?: number },
): Promise<EntityHubContactItem[]> {
  const session = await getSession()
  if (!session || !canViewEntityContacts(session)) return []

  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, nodeRole: true },
  })
  if (!category || !isEntityNodeRole(category.nodeRole as CategoryNodeRole)) {
    return []
  }

  const subtreeIds = await getCategorySubtreeIds(categoryId)
  const requestedKind =
    options?.roleKind && isContactRoleKind(options.roleKind) ? options.roleKind : undefined
  const limit = Math.min(Math.max(options?.limit ?? 100, 1), 200)

  const rows = await prisma.contact.findMany({
    where: {
      categoryId: { in: subtreeIds },
      ...(requestedKind ? { roleKind: requestedKind } : {}),
    },
    orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
    take: limit,
    include: {
      category: { select: { name: true } },
      creator: { select: { roleName: true } },
    },
  })

  return rows.map(mapContact)
}

export async function createContact(data: {
  categoryId: string
  name: string
  org?: string | null
  roleKind?: string
  phone?: string | null
  email?: string | null
  note?: string | null
  contractId?: string | null
}) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) {
      throw new Error(t('notLoggedIn'))
    }
    if (!canWriteEntityContacts(session)) {
      throw new Error(t('unauthorized'))
    }

    await assertEntityCategory(data.categoryId, t)

    const name = data.name?.trim().slice(0, MAX_NAME_LEN) || ''
    if (!name) {
      throw new Error(t('contactNameRequired'))
    }

    const email = normalizeEmail(data.email)
    if (email === undefined) {
      throw new Error(t('contactEmailInvalid'))
    }

    const roleKind =
      data.roleKind && isContactRoleKind(data.roleKind) ? data.roleKind : 'OTHER'

    if (data.contractId) {
      const contract = await prisma.contract.findUnique({
        where: { id: data.contractId },
        select: { id: true },
      })
      if (!contract) {
        throw new Error(t('recordNotFound'))
      }
    }

    const created = await prisma.contact.create({
      data: {
        name,
        org: trimOrNull(data.org, MAX_ORG_LEN),
        roleKind,
        phone: trimOrNull(data.phone, MAX_PHONE_LEN),
        email,
        note: trimOrNull(data.note, MAX_NOTE_LEN),
        categoryId: data.categoryId,
        contractId: data.contractId || null,
        creatorId: session.userId,
      },
      include: {
        category: { select: { name: true } },
        creator: { select: { roleName: true } },
      },
    })

    revalidatePath(`/entities/${data.categoryId}`)
    revalidatePath('/entities')

    return { success: true as const, contact: mapContact(created) }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}

export async function updateContact(
  contactId: string,
  data: {
    name?: string
    org?: string | null
    roleKind?: string
    phone?: string | null
    email?: string | null
    note?: string | null
    contractId?: string | null
  },
) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) {
      throw new Error(t('notLoggedIn'))
    }
    if (!canWriteEntityContacts(session)) {
      throw new Error(t('unauthorized'))
    }

    const existing = await prisma.contact.findUnique({
      where: { id: contactId },
      select: { id: true, categoryId: true },
    })
    if (!existing) {
      throw new Error(t('recordNotFound'))
    }

    const name =
      data.name !== undefined ? data.name.trim().slice(0, MAX_NAME_LEN) : undefined
    if (data.name !== undefined && !name) {
      throw new Error(t('contactNameRequired'))
    }

    let emailUpdate: string | null | undefined
    if (data.email !== undefined) {
      const normalized = normalizeEmail(data.email)
      if (normalized === undefined) {
        throw new Error(t('contactEmailInvalid'))
      }
      emailUpdate = normalized
    }

    const roleKind =
      data.roleKind !== undefined
        ? isContactRoleKind(data.roleKind)
          ? data.roleKind
          : 'OTHER'
        : undefined

    if (data.contractId) {
      const contract = await prisma.contract.findUnique({
        where: { id: data.contractId },
        select: { id: true },
      })
      if (!contract) {
        throw new Error(t('recordNotFound'))
      }
    }

    const updated = await prisma.contact.update({
      where: { id: contactId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(data.org !== undefined ? { org: trimOrNull(data.org, MAX_ORG_LEN) } : {}),
        ...(roleKind !== undefined ? { roleKind } : {}),
        ...(data.phone !== undefined
          ? { phone: trimOrNull(data.phone, MAX_PHONE_LEN) }
          : {}),
        ...(emailUpdate !== undefined ? { email: emailUpdate } : {}),
        ...(data.note !== undefined ? { note: trimOrNull(data.note, MAX_NOTE_LEN) } : {}),
        ...(data.contractId !== undefined ? { contractId: data.contractId || null } : {}),
      },
      include: {
        category: { select: { name: true } },
        creator: { select: { roleName: true } },
      },
    })

    revalidatePath(`/entities/${existing.categoryId}`)
    revalidatePath('/entities')

    return { success: true as const, contact: mapContact(updated) }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}

export async function deleteContact(contactId: string) {
  const locale = await getCurrentLocale()
  const t = createTranslator(locale)

  try {
    const session = await getSession()
    if (!session) {
      throw new Error(t('notLoggedIn'))
    }
    if (!canDeleteEntityContacts(session)) {
      throw new Error(t('unauthorized'))
    }

    const existing = await prisma.contact.findUnique({
      where: { id: contactId },
      select: { id: true, categoryId: true },
    })
    if (!existing) {
      throw new Error(t('recordNotFound'))
    }

    await prisma.contact.delete({ where: { id: contactId } })

    revalidatePath(`/entities/${existing.categoryId}`)
    revalidatePath('/entities')

    return { success: true as const }
  } catch (error: any) {
    return { success: false as const, error: error?.message || t('saveFailed') }
  }
}
