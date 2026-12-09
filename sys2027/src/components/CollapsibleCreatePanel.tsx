'use client'

import { useState, type ReactNode } from 'react'

/** List-first create: default collapsed; + button expands the form. */
export default function CollapsibleCreatePanel({
  buttonLabel,
  children,
  defaultOpen = false,
}: {
  buttonLabel: string
  children: ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`rounded-xl px-3 py-2 text-sm font-semibold ${
            open
              ? 'bg-zinc-100 text-zinc-700'
              : 'bg-zinc-900 text-white'
          }`}
        >
          {open ? '收起' : buttonLabel}
        </button>
      </div>
      {open ? (
        <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/80 p-3 sm:p-4">
          {children}
        </div>
      ) : null}
    </div>
  )
}
