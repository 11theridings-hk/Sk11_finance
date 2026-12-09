'use client'

import { useState } from 'react'
import { downloadQuotePdfFromElement } from '@/lib/quote-pdf-dom'

type Props = {
  quoteNumber: string
  shellId?: string
  missingLabel?: string
}

/** Download PDF from a print-shell element — no browser URL footer. */
export default function QuoteDomPdfButton({
  quoteNumber,
  shellId = 'quote-print-shell',
  missingLabel = '找不到文件內容',
}: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onDownload() {
    setBusy(true)
    setError('')
    try {
      const el = document.getElementById(shellId)
      if (!el) throw new Error(missingLabel)
      await downloadQuotePdfFromElement(el as HTMLElement, `${quoteNumber}.pdf`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '下載 PDF 失敗')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => void onDownload()}
        disabled={busy}
        className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? '產生 PDF…' : '下載 PDF'}
      </button>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  )
}
