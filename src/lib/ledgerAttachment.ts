/** Public-ledger attachment taxonomy (Record.attachments only). */
export const LEDGER_ATTACHMENT_KINDS = [
  'PAYMENT_NOTICE',
  'PAYMENT_PROOF',
  'FORMAL_RECEIPT',
  'OTHER',
] as const

export type LedgerAttachmentKindValue = (typeof LEDGER_ATTACHMENT_KINDS)[number]

/** Required for a complete ledger account (帳目); excludes OTHER. */
export const REQUIRED_LEDGER_ATTACHMENT_KINDS = [
  'PAYMENT_NOTICE',
  'PAYMENT_PROOF',
  'FORMAL_RECEIPT',
] as const satisfies readonly LedgerAttachmentKindValue[]

export type RequiredLedgerAttachmentKind = (typeof REQUIRED_LEDGER_ATTACHMENT_KINDS)[number]

export function isLedgerAttachmentKind(value: string): value is LedgerAttachmentKindValue {
  return (LEDGER_ATTACHMENT_KINDS as readonly string[]).includes(value)
}

export function normalizeLedgerAttachmentKind(
  value?: string | null
): LedgerAttachmentKindValue {
  if (value && isLedgerAttachmentKind(value)) return value
  return 'OTHER'
}

export function missingRequiredLedgerKinds(
  kinds: Array<string | null | undefined>
): RequiredLedgerAttachmentKind[] {
  const present = new Set(
    kinds
      .map((k) => (k ? normalizeLedgerAttachmentKind(k) : null))
      .filter((k): k is LedgerAttachmentKindValue => Boolean(k) && k !== 'OTHER')
  )
  return REQUIRED_LEDGER_ATTACHMENT_KINDS.filter((k) => !present.has(k))
}

export function isLedgerAttachmentComplete(kinds: Array<string | null | undefined>) {
  return missingRequiredLedgerKinds(kinds).length === 0
}
