'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { deleteEntityAttachment } from '@/app/actions/entities'
import IconTrash from '@/components/IconTrash'
import { prepareScheduleUploads } from '@/lib/media/client-webp'

export type EntityDocumentView = {
  id: string
  fileUrl: string
  fileName: string | null
  sourceName: string | null
  size: number | null
  createdAtLabel: string
}

type PendingFile = {
  key: string
  file: File
  displayName: string
}

function formatBytes(n: number | null) {
  if (!n || n <= 0) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

async function uploadEntityDocuments(
  entityId: string,
  pending: PendingFile[],
  onStatus?: (msg: string) => void
) {
  if (pending.length === 0) return
  onStatus?.(`① 轉檔中（${pending.length}）…`)
  const prepared = await prepareScheduleUploads(
    pending.map((p) => p.file),
    (msg) => onStatus?.(`① ${msg}`)
  )
  if (prepared.length === 0) throw new Error('轉檔失敗：沒有可上傳的內容')

  const files = prepared.map((p, i) => ({
    ...p,
    displayName: pending[i]?.displayName?.trim() || p.sourceName.replace(/\.[^.]+$/, ''),
  }))

  onStatus?.(`② 上傳中（${files.length}）…`)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 60000)
  let res: Response
  try {
    res = await fetch('/api/entities/attachments', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entityId, files }),
      signal: controller.signal,
    })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('上傳逾時（60s）')
    }
    throw err instanceof Error ? err : new Error(String(err))
  } finally {
    window.clearTimeout(timer)
  }

  const rawText = await res.text()
  let json: { error?: string; ok?: boolean } | null = null
  try {
    json = JSON.parse(rawText) as { error?: string; ok?: boolean }
  } catch {
    json = null
  }
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `上傳失敗 HTTP ${res.status}`)
  }
}

export default function EntityDocumentsPanel({
  entityId,
  documents,
  canManage,
}: {
  entityId: string
  documents: EntityDocumentView[]
  canManage: boolean
}) {
  const router = useRouter()
  const [pending, setPending] = useState<PendingFile[]>([])
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  async function onUpload() {
    if (!pending.length) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await uploadEntityDocuments(entityId, pending, setStatus)
      setPending([])
      setStatus('')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '上傳失敗')
      setStatus('')
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(id: string) {
    if (!confirm('刪除此文件？')) return
    setBusy(true)
    setError('')
    try {
      await deleteEntityAttachment(entityId, id)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '刪除失敗')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-zinc-900">文件</h2>
      <p className="mt-1 text-xs text-zinc-500">
        實體專屬文件庫（合約掃描、牌照等）。與項目／Ledger 附件分開儲存。
      </p>

      {documents.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">尚無文件</p>
      ) : (
        <ul className="mt-3 divide-y divide-zinc-100 text-sm">
          {documents.map((doc) => (
            <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <a
                  href={doc.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-zinc-900 underline"
                >
                  {doc.sourceName || doc.fileName || doc.id}
                </a>
                <div className="text-xs text-zinc-500">
                  {doc.createdAtLabel}
                  {doc.size ? ` · ${formatBytes(doc.size)}` : ''}
                </div>
              </div>
              {canManage ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onDelete(doc.id)}
                  className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 disabled:opacity-50"
                  aria-label="刪除"
                >
                  <IconTrash className="h-4 w-4" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canManage ? (
        <div className="mt-3 space-y-2 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/80 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-zinc-500">上載文件</div>
            <label
              className={`relative inline-flex cursor-pointer items-center overflow-hidden rounded-lg bg-zinc-900 px-2 py-1 text-xs font-semibold text-white ${
                busy ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              <span>加入 PDF／圖</span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/jpg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
                multiple
                disabled={busy}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || [])
                  e.target.value = ''
                  if (!picked.length) return
                  setPending((prev) => [
                    ...prev,
                    ...picked.map((file) => ({
                      key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
                      file,
                      displayName: file.name.replace(/\.[^.]+$/, ''),
                    })),
                  ])
                }}
              />
            </label>
          </div>
          {pending.length > 0 ? (
            <ul className="space-y-1 text-xs text-zinc-700">
              {pending.map((p) => (
                <li key={p.key} className="flex items-center gap-2">
                  <input
                    value={p.displayName}
                    onChange={(e) =>
                      setPending((prev) =>
                        prev.map((x) =>
                          x.key === p.key ? { ...x, displayName: e.target.value } : x
                        )
                      )
                    }
                    className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-2 py-1"
                    disabled={busy}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    className="text-red-700"
                    onClick={() => setPending((prev) => prev.filter((x) => x.key !== p.key))}
                  >
                    移除
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {status ? <p className="text-xs text-amber-800">{status}</p> : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button
            type="button"
            disabled={busy || pending.length === 0}
            onClick={() => void onUpload()}
            className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? '處理中…' : `上傳 ${pending.length || ''}`.trim()}
          </button>
        </div>
      ) : null}
    </section>
  )
}
