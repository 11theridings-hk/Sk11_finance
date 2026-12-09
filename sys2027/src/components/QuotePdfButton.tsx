'use client'

import { useState } from 'react'

type Props = {
  quoteId: string
  quoteNumber: string
}

/**
 * Opens the print layout. Prefer「下載 PDF」on that page (DOM→PDF, no URL footer).
 * Browser print is still available for preview; users must disable headers/footers.
 */
export default function QuotePdfButton({ quoteId }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function openPrint(autodownload: boolean) {
    setBusy(true)
    setError('')
    const url = `/quotes/${quoteId}/print${autodownload ? '?autodownload=1' : ''}`
    const win = window.open(url, '_blank', 'noopener,noreferrer')
    if (!win) {
      setError('無法開啟預覽視窗，請允許彈出式視窗後重試。')
      setBusy(false)
      return
    }
    setBusy(false)
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => openPrint(true)}
          disabled={busy}
          className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? '開啟中…' : '下載 PDF'}
        </button>
        <a
          href={`/quotes/${quoteId}/print`}
          target="_blank"
          rel="noreferrer"
          className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-800"
        >
          預覽／列印
        </a>
      </div>
      <p className="text-[11px] text-zinc-500">
        下載 PDF 不會帶出系統網址。若用瀏覽器列印，請取消勾選「頁首與頁尾」。
      </p>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  )
}
