'use client'

import OcrNoteButton, { type OcrResolvedPayload } from '@/components/OcrNoteButton'
import LedgerAttachmentKindSelect from '@/components/LedgerAttachmentKindSelect'
import type { ClientAttachment } from '@/lib/image'
import type { LedgerAttachmentKindValue } from '@/lib/ledgerAttachment'
import type { OcrContext } from '@/lib/ocr'
import { createTranslator, type Locale } from '@/lib/i18n'
import type { ChangeEvent } from 'react'

type Props = {
  locale: Locale
  attachments: ClientAttachment[]
  ocrAttachmentIndex: number
  attachmentNote: string
  ocrContext: OcrContext
  disabled?: boolean
  /** When set, show public-ledger attachment taxonomy select. */
  ledgerKind?: LedgerAttachmentKindValue
  onLedgerKindChange?: (next: LedgerAttachmentKindValue) => void
  notePlaceholder?: string
  /**
   * `header` (default) matches ledger/contract forms.
   * `footer` keeps OCR available but secondary — preferred for matters.
   */
  ocrPlacement?: 'header' | 'footer'
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void
  onAttachmentNoteChange: (value: string) => void
  onSelectIndex: (index: number, note?: string | null) => void
  onRemoveAt: (index: number) => void
  onOcrResolved: (payload: OcrResolvedPayload | string) => void
  className?: string
}

export default function PendingAttachmentsField({
  locale,
  attachments,
  ocrAttachmentIndex,
  attachmentNote,
  ocrContext,
  disabled,
  ledgerKind,
  onLedgerKindChange,
  notePlaceholder,
  ocrPlacement = 'header',
  onFileChange,
  onAttachmentNoteChange,
  onSelectIndex,
  onRemoveAt,
  onOcrResolved,
  className,
}: Props) {
  const t = createTranslator(locale)
  const inputClass =
    'w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none ring-[#007AFF]/30 placeholder:text-gray-400 focus:ring-2 disabled:opacity-60'
  const ocrButton = (
    <OcrNoteButton
      locale={locale}
      attachments={attachments}
      context={ocrContext}
      onResolved={onOcrResolved}
      disabled={disabled}
    />
  )

  return (
    <div
      className={
        className ||
        'space-y-3 rounded-2xl border border-dashed border-gray-300 bg-[#F9F9FB] p-4 sm:col-span-2'
      }
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500">
          {t('attachment')}{' '}
          <span className="normal-case font-normal">({t('attachmentAcceptHint')})</span>
        </label>
        {ocrPlacement === 'header' ? ocrButton : null}
      </div>

      <input
        type="file"
        accept="image/*,application/pdf"
        onChange={onFileChange}
        disabled={disabled}
        className="w-full cursor-pointer text-sm text-gray-600 file:mr-4 file:rounded-xl file:border-0 file:bg-[#007AFF]/10 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-[#007AFF] hover:file:bg-[#007AFF]/20 disabled:opacity-60"
      />

      {ledgerKind != null && onLedgerKindChange ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500">
              {t('ledgerAttachKind')}
            </label>
            <LedgerAttachmentKindSelect
              locale={locale}
              value={ledgerKind}
              onChange={onLedgerKindChange}
              disabled={disabled}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500">
              {t('note')}
            </label>
            <input
              type="text"
              value={attachmentNote}
              onChange={(event) => onAttachmentNoteChange(event.target.value)}
              disabled={disabled}
              placeholder={notePlaceholder || t('attachmentNotePlaceholder')}
              className={inputClass}
            />
          </div>
        </div>
      ) : (
        <input
          type="text"
          value={attachmentNote}
          onChange={(event) => onAttachmentNoteChange(event.target.value)}
          disabled={disabled}
          placeholder={notePlaceholder || t('attachmentTypePlaceholder')}
          className={inputClass}
        />
      )}

      {ledgerKind != null ? (
        <p className="text-xs text-gray-500">{t('ledgerAttachRequiredHint')}</p>
      ) : null}

      {attachments.length > 0 ? (
        <div className="space-y-2">
          {attachments.length > 1 ? (
            <div className="text-xs font-medium text-[#007AFF]">
              {t('pdfPagesReady').replace('{{count}}', String(attachments.length))}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {attachments.map((item, index) => (
              <div
                key={`${item.size}-${index}-${item.pageIndex || 0}`}
                className={`relative rounded-lg border p-1 ${
                  index === ocrAttachmentIndex
                    ? 'border-[#007AFF] ring-2 ring-[#007AFF]/20'
                    : 'border-gray-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectIndex(index, item.note)}
                  disabled={disabled}
                  className="block"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.url} alt="" className="h-16 w-16 rounded object-cover" />
                  {(item.pageIndex || attachments.length > 1) && (
                    <div className="mt-0.5 text-center text-[10px] text-gray-500">
                      {item.pageIndex ?? index + 1}
                    </div>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveAt(index)}
                  disabled={disabled}
                  className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-gray-800 text-[10px] leading-none text-white disabled:opacity-50"
                  aria-label={t('delete')}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          {attachments.length === 1 ? (
            <div className="flex w-fit items-center space-x-2 rounded-lg bg-[#34C759]/10 p-2 text-xs font-medium text-[#34C759]">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clipRule="evenodd"
                />
              </svg>
              <span>
                {t('imageCompressed')}: {(attachments[0].size / 1024).toFixed(1)} KB
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {ocrPlacement === 'footer' ? <div className="flex justify-end">{ocrButton}</div> : null}
    </div>
  )
}
