'use client'

import { createTranslator, type Locale } from '@/lib/i18n'
import {
  LEDGER_ATTACHMENT_KINDS,
  type LedgerAttachmentKindValue,
} from '@/lib/ledgerAttachment'

export function ledgerAttachmentKindLabel(
  t: ReturnType<typeof createTranslator>,
  kind: LedgerAttachmentKindValue
) {
  switch (kind) {
    case 'PAYMENT_NOTICE':
      return t('ledgerAttachPaymentNotice')
    case 'PAYMENT_PROOF':
      return t('ledgerAttachPaymentProof')
    case 'FORMAL_RECEIPT':
      return t('ledgerAttachFormalReceipt')
    default:
      return t('ledgerAttachOther')
  }
}

export default function LedgerAttachmentKindSelect({
  locale,
  value,
  onChange,
  className,
  disabled,
  id,
}: {
  locale: Locale
  value: LedgerAttachmentKindValue
  onChange: (next: LedgerAttachmentKindValue) => void
  className?: string
  disabled?: boolean
  id?: string
}) {
  const t = createTranslator(locale)

  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as LedgerAttachmentKindValue)}
      className={className}
      aria-label={t('ledgerAttachKind')}
    >
      {LEDGER_ATTACHMENT_KINDS.map((kind) => (
        <option key={kind} value={kind}>
          {ledgerAttachmentKindLabel(t, kind)}
        </option>
      ))}
    </select>
  )
}
