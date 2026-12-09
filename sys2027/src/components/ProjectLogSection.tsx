'use client'

import { useState } from 'react'
import CollapsibleCreatePanel from '@/components/CollapsibleCreatePanel'

export type ProjectLogEntry = {
  id: string
  body: string
  createdAtLabel: string
  authorName: string
}

export default function ProjectLogSection({
  canCreate,
  entries,
  action,
}: {
  canCreate: boolean
  entries: ProjectLogEntry[]
  action: (formData: FormData) => Promise<void>
}) {
  const [openKey, setOpenKey] = useState(0)

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">項目日誌</h2>
          <p className="mt-1 text-xs text-zinc-500">現場進度、材料到貨、客戶溝通等文字記錄。</p>
        </div>
        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">
          {entries.length} 則
        </span>
      </div>

      {canCreate ? (
        <div className="mt-3">
          <CollapsibleCreatePanel key={openKey} buttonLabel="＋ 新增日誌">
            <form
              action={async (fd) => {
                await action(fd)
                setOpenKey((k) => k + 1)
              }}
              className="space-y-3"
            >
              <textarea
                name="body"
                required
                rows={3}
                placeholder="現場進度、材料到貨、客戶溝通…"
                className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-base sm:text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white sm:w-auto"
              >
                發佈更新
              </button>
            </form>
          </CollapsibleCreatePanel>
        </div>
      ) : null}

      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">尚無日誌</p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {entries.map((u) => (
            <li key={u.id} className="rounded-xl bg-zinc-50 px-3 py-2">
              <div className="whitespace-pre-wrap text-zinc-900">{u.body}</div>
              <div className="mt-1 text-xs text-zinc-500">
                {u.createdAtLabel} · {u.authorName}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
