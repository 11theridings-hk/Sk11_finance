import { hasPublicLedgerAccess, type SessionLike } from '@/lib/access'

export const CONTACT_ROLE_KINDS = [
  'AUDITOR',
  'LAW_FIRM',
  'MAINTENANCE',
  'LICENSE_AGENT',
  'VENDOR',
  'OTHER',
] as const

export type ContactRoleKindValue = (typeof CONTACT_ROLE_KINDS)[number]

export type EntityHubContactItem = {
  id: string
  name: string
  org: string | null
  roleKind: ContactRoleKindValue
  phone: string | null
  email: string | null
  note: string | null
  categoryId: string
  categoryName: string | null
  contractId: string | null
  creatorName: string | null
  createdAt: string
  updatedAt: string
}

export function isContactRoleKind(value: string): value is ContactRoleKindValue {
  return (CONTACT_ROLE_KINDS as readonly string[]).includes(value)
}

/** Align with Documents: admin or public-ledger member may view. */
export function canViewEntityContacts(session: SessionLike | null | undefined) {
  return Boolean(session?.isAdmin || hasPublicLedgerAccess(session))
}

/** Prefer admin write (same posture as Document upload after Hub hardening). */
export function canWriteEntityContacts(session: SessionLike | null | undefined) {
  return Boolean(session?.isAdmin)
}

export function canDeleteEntityContacts(session: SessionLike | null | undefined) {
  return Boolean(session?.isAdmin)
}
