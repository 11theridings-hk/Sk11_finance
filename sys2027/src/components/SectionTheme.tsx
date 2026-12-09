'use client'

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

function areaFromPath(pathname: string) {
  if (pathname.startsWith('/finance')) return 'finance'
  if (pathname.startsWith('/projects') || pathname.startsWith('/schedule')) return 'projects'
  if (pathname.startsWith('/quotes')) return 'quotes'
  if (pathname.startsWith('/contacts')) return 'contacts'
  if (pathname.startsWith('/settings')) return 'settings'
  if (pathname.startsWith('/login')) return 'auth'
  return 'home'
}

/** Soft pastel page backgrounds per major area so users know where they are. */
export default function SectionTheme() {
  const pathname = usePathname()

  useEffect(() => {
    const area = areaFromPath(pathname || '/')
    document.body.dataset.area = area
    return () => {
      delete document.body.dataset.area
    }
  }, [pathname])

  return null
}
