'use client'

import { useEffect, useRef } from 'react'
import { downloadQuotePdfFromElement } from '@/lib/quote-pdf-dom'

/**
 * One-shot auto download. On iOS, closing the system PDF viewer returns to this
 * page; without stripping ?autodownload=1 / session guard, download loops forever.
 */
export default function AutoDownloadPdf({
  enabled,
  quoteNumber,
  shellId = 'quote-print-shell',
}: {
  enabled: boolean
  quoteNumber: string
  shellId?: string
}) {
  const ran = useRef(false)

  useEffect(() => {
    if (!enabled || ran.current) return

    const storageKey = `pdf-autodl:${shellId}:${quoteNumber}:${window.location.pathname}`
    try {
      if (sessionStorage.getItem(storageKey) === '1') {
        stripAutodownloadParam()
        return
      }
      sessionStorage.setItem(storageKey, '1')
    } catch {
      // private mode etc.
    }

    ran.current = true
    stripAutodownloadParam()

    const timer = window.setTimeout(() => {
      const node = document.getElementById(shellId)
      if (!node) return
      void downloadQuotePdfFromElement(node as HTMLElement, `${quoteNumber}.pdf`).catch(
        () => undefined
      )
    }, 500)
    return () => window.clearTimeout(timer)
  }, [enabled, quoteNumber, shellId])

  return null
}

function stripAutodownloadParam() {
  try {
    const url = new URL(window.location.href)
    let changed = false
    for (const key of ['autodownload', 'autoprint']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key)
        changed = true
      }
    }
    if (changed) {
      const next = url.pathname + (url.search ? url.search : '') + url.hash
      window.history.replaceState({}, '', next)
    }
  } catch {
    // ignore
  }
}
