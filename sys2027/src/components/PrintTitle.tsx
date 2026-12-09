'use client'

import { useEffect } from 'react'

/** Set document.title so browser print headers (if enabled) do not show the app system name. */
export default function PrintTitle({ title }: { title: string }) {
  useEffect(() => {
    const prev = document.title
    document.title = title
    return () => {
      document.title = prev
    }
  }, [title])
  return null
}
