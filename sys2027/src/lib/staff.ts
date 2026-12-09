import { prisma } from './prisma'
import { ROLE_LABELS } from './roles'

export type StaffOption = {
  id: string
  name: string
  email: string
  phoneDigits: string | null
  role: string
}

export async function listStaffOptions(): Promise<StaffOption[]> {
  const users = await prisma.user.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, email: true, phoneDigits: true, role: true },
  })
  return users.map((u) => ({
    ...u,
    role: ROLE_LABELS[u.role] || u.role,
  }))
}

export async function resolveOwnerId(
  raw: FormDataEntryValue | null | undefined,
  fallbackUserId: string
) {
  const id = String(raw || '').trim()
  if (!id) return fallbackUserId
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } })
  return user?.id || fallbackUserId
}

export type OwnerContact = {
  id: string
  name: string
  email: string
  phoneDigits: string | null
  roleLabel?: string
} | null

export function ownerContactBlock(owner: OwnerContact) {
  if (!owner) return '（未指定負責人）'
  return [
    owner.name + (owner.roleLabel ? `（${owner.roleLabel}）` : ''),
    owner.phoneDigits ? `電話 ${owner.phoneDigits}` : null,
    owner.email,
  ]
    .filter(Boolean)
    .join('\n')
}
