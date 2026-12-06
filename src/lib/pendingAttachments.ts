'use client'

import { useCallback, useState, type ChangeEvent } from 'react'
import {
  compressImage,
  MAX_PDF_PAGES,
  prepareAttachments,
  type ClientAttachment,
} from '@/lib/image'
import type { OcrResolvedPayload } from '@/components/OcrNoteButton'
import type { LedgerAttachmentKindValue } from '@/lib/ledgerAttachment'
import { createTranslator, type Locale } from '@/lib/i18n'

export type PendingAttachmentPayload = {
  url: string
  size: number
  note?: string
  ledgerKind?: LedgerAttachmentKindValue
}

/** Best-effort normalize OCR date strings into YYYY-MM-DD for `<input type="date">`. */
function normalizeIsoDate(value?: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (isoMatch) {
    const [, y, m, d] = isoMatch
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString().slice(0, 10)
}

export function usePendingAttachments(locale: Locale) {
  const t = createTranslator(locale)
  const [attachments, setAttachments] = useState<ClientAttachment[]>([])
  const [ocrAttachmentIndex, setOcrAttachmentIndex] = useState(0)
  const [attachmentNote, setAttachmentNote] = useState('')
  const [ocrMemo, setOcrMemo] = useState('')

  const reset = useCallback(() => {
    setAttachments([])
    setOcrAttachmentIndex(0)
    setAttachmentNote('')
    setOcrMemo('')
  }, [])

  const handleFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      if (!file) return
      try {
        const result = await prepareAttachments(file)
        if (result.truncated) {
          alert(
            t('pdfPagesTruncated')
              .replace('{{total}}', String(result.totalPages))
              .replace('{{max}}', String(MAX_PDF_PAGES)),
          )
        }
        setAttachments(result.attachments)
        setOcrAttachmentIndex(0)
        setAttachmentNote(result.attachments[0]?.note || '')
      } catch {
        try {
          const fallback = await compressImage(file, 200)
          setAttachments([fallback])
          setOcrAttachmentIndex(0)
          setAttachmentNote(fallback.note || '')
        } catch {
          alert(t('imageCompressionFailed'))
        }
      }
      // Allow re-selecting the same file.
      event.target.value = ''
    },
    [t],
  )

  const removeAt = useCallback(
    (index: number) => {
      setAttachments((prev) => {
        const next = prev.filter((_, i) => i !== index)
        let nextOcr = ocrAttachmentIndex
        if (index < ocrAttachmentIndex) nextOcr = ocrAttachmentIndex - 1
        else if (index === ocrAttachmentIndex) nextOcr = 0
        nextOcr = Math.min(nextOcr, Math.max(0, next.length - 1))
        queueMicrotask(() => {
          setOcrAttachmentIndex(nextOcr)
          setAttachmentNote(next[nextOcr]?.note || '')
        })
        return next
      })
    },
    [ocrAttachmentIndex],
  )

  const selectIndex = useCallback((index: number, note?: string | null) => {
    setOcrAttachmentIndex(index)
    setAttachmentNote(note || '')
  }, [])

  const updateAttachmentNote = useCallback(
    (value: string) => {
      setAttachmentNote(value)
      setAttachments((prev) =>
        prev.map((item, index) =>
          index === (prev[ocrAttachmentIndex] ? ocrAttachmentIndex : 0)
            ? { ...item, note: value }
            : item,
        ),
      )
    },
    [ocrAttachmentIndex],
  )

  const applyOcrPayload = useCallback(
    (
      payload: OcrResolvedPayload | string,
      setters: {
        setContent?: (updater: (current: string) => string) => void
        setNote?: (updater: (current: string) => string) => void
        setAmount?: (value: string) => void
        setTitle?: (updater: (current: string) => string) => void
        setDate?: (value: string) => void
        setEffectiveDate?: (value: string) => void
        setExpiryDate?: (value: string) => void
        /**
         * `full` = ledger-style content/note fill.
         * `light` = contract-style: amount/title/dates only; skip long note dumps.
         */
        mode?: 'full' | 'light'
      } = {},
    ) => {
      const mode = setters.mode || 'full'
      if (typeof payload === 'string') {
        if (mode === 'light') {
          setters.setTitle?.((current) => (current.trim() ? current : payload))
          setters.setContent?.((current) => (current.trim() ? current : payload))
        } else {
          setters.setContent?.((current) =>
            current.trim() ? `${current.trim()}\n${payload}` : payload,
          )
        }
        setOcrMemo((current) => {
          const line = `${locale === 'en' ? 'OCR' : '圖像辨識'}: ${payload}`
          return current.trim() ? `${current.trim()}\n${line}` : line
        })
        return
      }

      if (payload.amount != null) {
        setters.setAmount?.(String(Math.abs(payload.amount)))
      }

      const documentDate = normalizeIsoDate(payload.parsed?.documentDate)
      if (documentDate) {
        setters.setDate?.(documentDate)
        setters.setEffectiveDate?.(documentDate)
      }

      if (payload.contentText) {
        if (mode === 'light') {
          // Prefer empty-field fill only — no clause/detail dump.
          setters.setTitle?.((current) =>
            current.trim() ? current : payload.contentText,
          )
          setters.setContent?.((current) =>
            current.trim() ? current : payload.contentText,
          )
        } else {
          setters.setContent?.((current) =>
            current.trim() ? `${current.trim()}\n${payload.contentText}` : payload.contentText,
          )
          setters.setTitle?.((current) =>
            current.trim() ? current : payload.contentText,
          )
        }
      }

      // Light mode skips long noteText (renewal contracts are not clause extractors).
      if (mode !== 'light' && payload.noteText) {
        setters.setNote?.((current) =>
          current.trim() ? `${current.trim()}\n${payload.noteText}` : payload.noteText,
        )
      }

      if (payload.contentText || (mode !== 'light' && payload.noteText)) {
        setOcrMemo((current) => {
          const parts = [
            payload.contentText && `內容: ${payload.contentText}`,
            mode !== 'light' && payload.noteText && `備註: ${payload.noteText}`,
            documentDate && `日期: ${documentDate}`,
          ].filter(Boolean)
          const line = `${locale === 'en' ? 'OCR' : '圖像辨識'}:\n${parts.join('\n')}`
          return current.trim() ? `${current.trim()}\n${line}` : line
        })
      }
      if (payload.attachmentMemo) {
        setAttachments((prev) => {
          const ocrIndex =
            payload.pageIndexes?.find((index) => prev[index]) ??
            (prev[ocrAttachmentIndex] ? ocrAttachmentIndex : 0)
          queueMicrotask(() => setAttachmentNote(payload.attachmentMemo))
          return prev.map((item, index) =>
            index === ocrIndex ? { ...item, note: payload.attachmentMemo } : item,
          )
        })
      }
    },
    [locale, ocrAttachmentIndex],
  )

  const toPayload = useCallback(
    (ledgerKind?: LedgerAttachmentKindValue): PendingAttachmentPayload[] | undefined => {
      if (attachments.length === 0) return undefined
      return attachments.map((item) => ({
        url: item.url,
        size: item.size,
        note: item.note || attachmentNote || undefined,
        ...(ledgerKind ? { ledgerKind } : {}),
      }))
    },
    [attachmentNote, attachments],
  )

  return {
    attachments,
    ocrAttachmentIndex,
    attachmentNote,
    ocrMemo,
    reset,
    handleFileChange,
    removeAt,
    selectIndex,
    updateAttachmentNote,
    applyOcrPayload,
    toPayload,
  }
}
