import { hasPublicLedgerAccess, type SessionLike } from '@/lib/access'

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
