'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import CollapsibleCreatePanel from '@/components/CollapsibleCreatePanel'
import {
  addProjectScheduleItem,
  deleteProjectScheduleItem,
  deleteScheduleItemAttachment,
  toggleProjectScheduleComplete,
  updateProjectScheduleItem,
} from '@/app/actions/projects'
import IconTrash from '@/components/IconTrash'
import { prepareScheduleUploads } from '@/lib/media/client-webp'
import {
  formatHkRange,
  scheduleKindLabel,
  SCHEDULE_KINDS,
  toHkDatetimeLocal,
} from '@/lib/schedule'

export type ScheduleAttachmentView = {
  id: string
  fileUrl: string
  fileName: string | null
  sourceName: string | null
  size: number | null
}

export type ScheduleItemView = {
  id: string
  kind: string
  title: string
  location: string | null
  notes: string | null
  startsAt: string
  endsAt: string | null
  completedAt: string | null
  attachments: ScheduleAttachmentView[]
}

const inputClass =
  'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base sm:text-sm'

function ScheduleFields({
  defaults,
}: {
  defaults?: Partial<{
    kind: string
    title: string
    location: string
    notes: string
    startsAt: string
    endsAt: string
  }>
}) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">類型</span>
          <select name="kind" defaultValue={defaults?.kind || 'SET'} className={inputClass} required>
            {SCHEDULE_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">工作名稱</span>
          <input
            name="title"
            required
            defaultValue={defaults?.title || ''}
            placeholder="例如：主舞台 Set／拆場"
            className={inputClass}
          />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-zinc-500">地點</span>
        <input
          name="location"
          defaultValue={defaults?.location || ''}
          placeholder="場館／廳號／裝台位置"
          className={inputClass}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">開始（香港時間）</span>
          <input
            type="datetime-local"
            name="startsAt"
            required
            defaultValue={defaults?.startsAt || ''}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">結束（可留空）</span>
          <input
            type="datetime-local"
            name="endsAt"
            defaultValue={defaults?.endsAt || ''}
            className={inputClass}
          />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-zinc-500">詳情／內容</span>
        <textarea
          name="notes"
          rows={3}
          defaultValue={defaults?.notes || ''}
          placeholder="人手、物料、注意事項…"
          className={inputClass}
        />
      </label>
    </div>
  )
}

function formatBytes(n: number | null) {
  if (!n || n <= 0) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function AttachmentPanel({
  attachments,
  canEdit,
  uploading,
  uploadStatus,
  pending,
  onUpload,
  onDelete,
}: {
  attachments: ScheduleAttachmentView[]
  canEdit: boolean
  uploading: boolean
  uploadStatus: string
  pending: boolean
  onUpload: (files: File[]) => void
  onDelete: (attachmentId: string) => void
}) {
  return (
    <div className="mt-3 border-t border-zinc-200/80 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-zinc-500">
          施工圖附件 · {attachments.length}
        </div>
        {canEdit ? (
          // iOS Safari: display:none / .hidden file inputs ignore label taps — keep opacity-0 overlay.
          <label
            className={`relative inline-flex cursor-pointer items-center overflow-hidden rounded-lg bg-white px-2 py-1 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200 ${
              uploading || pending ? 'pointer-events-none opacity-50' : ''
            }`}
          >
            <span>{uploading ? '處理中…' : '上傳 PDF／圖'}</span>
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/jpg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
              multiple
              disabled={uploading || pending}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onChange={(e) => {
                // Copy File objects BEFORE clearing value — iOS FileList goes empty after reset.
                const picked = Array.from(e.target.files || [])
                e.target.value = ''
                if (picked.length > 0) onUpload(picked)
              }}
            />
          </label>
        ) : null}
      </div>
      {uploadStatus ? (
        <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-900">
          {uploadStatus}
        </p>
      ) : null}
      {attachments.length > 0 ? (
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {attachments.map((att) => (
            <li key={att.id} className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={att.fileUrl}
                alt={att.fileName || 'attachment'}
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="flex items-start justify-between gap-1 px-2 py-1.5">
                <div className="min-w-0">
                  <div className="truncate text-[10px] text-zinc-600">
                    {att.sourceName || att.fileName}
                  </div>
                  <div className="text-[10px] text-zinc-400">{formatBytes(att.size)}</div>
                </div>
                {canEdit ? (
                  <button
                    type="button"
                    disabled={pending}
                    className="btn-danger-ghost inline-flex shrink-0 items-center justify-center"
                    onClick={() => {
                      if (!window.confirm('刪除此附件？')) return
                      onDelete(att.id)
                    }}
                    aria-label="刪除附件"
                    title="刪除附件"
                  >
                    <IconTrash className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-zinc-400">尚未上傳施工圖。</p>
      )}
    </div>
  )
}

export default function ProjectScheduleSection({
  projectId,
  items,
  canEdit,
  canCreate = canEdit,
}: {
  projectId: string
  items: ScheduleItemView[]
  canEdit: boolean
  /** 新增工作行；成員角色可被公司設定關閉 */
  canCreate?: boolean
}) {
  const router = useRouter()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [uploadStatus, setUploadStatus] = useState('')
  const [error, setError] = useState('')

  async function run(action: () => Promise<void>, opts?: { keepEditing?: boolean }) {
    setPending(true)
    setError('')
    try {
      await action()
      if (!opts?.keepEditing) setEditingId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失敗')
    } finally {
      setPending(false)
    }
  }

  async function onUpload(itemId: string, picked: File[]) {
    if (!picked.length) return
    setUploadingId(itemId)
    setError('')
    setUploadStatus(`① 已選 ${picked.length} 個檔，轉檔中…`)
    try {
      const files = await prepareScheduleUploads(picked, (msg) => {
        setUploadStatus(`① ${msg}`)
      })
      if (files.length === 0) throw new Error('【轉檔失敗】沒有可上傳的內容')

      setUploadStatus(`② 上傳中（${files.length} 張）…`)
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 60000)
      let res: Response
      try {
        res = await fetch('/api/schedule/attachments', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, itemId, files }),
          signal: controller.signal,
        })
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw new Error('【上傳失敗】逾時（60s）— 多半係伺服器／網絡問題')
        }
        throw new Error(
          `【上傳失敗】網絡錯誤：${err instanceof Error ? err.message : String(err)}`
        )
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
        throw new Error(
          `【上傳失敗】${json?.error || `HTTP ${res.status}`} ${rawText.slice(0, 120)}`
        )
      }
      setUploadStatus('③ 完成，重新整理…')
      router.refresh()
      setUploadStatus('')
    } catch (err) {
      const nested =
        err && typeof err === 'object' && 'cause' in err && (err as { cause?: unknown }).cause
      const msg =
        nested instanceof Error
          ? nested.message
          : err instanceof Error
            ? err.message
            : '失敗'
      setError(msg || '失敗')
      setUploadStatus('')
    } finally {
      setUploadingId(null)
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">工作排程</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Set／拆／演出等時段。列表優先；有權限可撳「＋ 新增工作」展開表單。
          </p>
        </div>
        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">
          {items.length} 項
        </span>
      </div>

      {canCreate ? (
        <div className="mt-3">
          <CollapsibleCreatePanel buttonLabel="＋ 新增工作">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                const fd = new FormData(form)
                void run(async () => {
                  await addProjectScheduleItem(projectId, fd)
                  form.reset()
                })
              }}
            >
              <h3 className="text-sm font-semibold text-zinc-900">新增加一項工作</h3>
              <ScheduleFields />
              <button
                type="submit"
                disabled={pending}
                className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto"
              >
                {pending ? '儲存中…' : '加入工作'}
              </button>
            </form>
          </CollapsibleCreatePanel>
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">尚未加入工作。可新增例如「Set」與「拆」兩段。</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((item) => {
            const startsAt = new Date(item.startsAt)
            const endsAt = item.endsAt ? new Date(item.endsAt) : null
            const done = Boolean(item.completedAt)
            const isEditing = editingId === item.id
            const uploading = uploadingId === item.id
            const statusForItem = uploading ? uploadStatus : ''

            return (
              <li
                key={item.id}
                className={`rounded-xl border px-3 py-3 ${
                  done ? 'border-emerald-100 bg-emerald-50/60' : 'border-zinc-100 bg-zinc-50'
                }`}
              >
                {isEditing && canEdit ? (
                  <div className="space-y-3">
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault()
                        const fd = new FormData(e.currentTarget)
                        void run(() => updateProjectScheduleItem(projectId, item.id, fd))
                      }}
                    >
                      <ScheduleFields
                        defaults={{
                          kind: item.kind,
                          title: item.title,
                          location: item.location || '',
                          notes: item.notes || '',
                          startsAt: toHkDatetimeLocal(startsAt),
                          endsAt: endsAt ? toHkDatetimeLocal(endsAt) : '',
                        }}
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          disabled={pending}
                          className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          儲存
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => setEditingId(null)}
                          className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-zinc-700 ring-1 ring-zinc-200"
                        >
                          取消
                        </button>
                      </div>
                    </form>
                    <AttachmentPanel
                      attachments={item.attachments}
                      canEdit={canEdit}
                      uploading={uploading}
                      uploadStatus={statusForItem}
                      pending={pending}
                      onUpload={(files) => void onUpload(item.id, files)}
                      onDelete={(attachmentId) =>
                        void run(
                          () => deleteScheduleItemAttachment(projectId, item.id, attachmentId),
                          { keepEditing: true }
                        )
                      }
                    />
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-zinc-500">
                          {scheduleKindLabel(item.kind)}
                          {done ? ' · 已完成' : ''}
                        </div>
                        <div
                          className={`mt-0.5 font-medium ${done ? 'text-zinc-500 line-through' : 'text-zinc-900'}`}
                        >
                          {item.title}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Link
                          href={`/schedule/items/${item.id}/print`}
                          className="rounded-lg bg-zinc-900 px-2 py-1 text-xs font-semibold text-white"
                        >
                          生成 PDF
                        </Link>
                        {canEdit ? (
                          <>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() =>
                                void run(() => toggleProjectScheduleComplete(projectId, item.id))
                              }
                              className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200"
                            >
                              {done ? '重開' : '完成'}
                            </button>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => setEditingId(item.id)}
                              className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200"
                            >
                              編輯
                            </button>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => {
                                if (!window.confirm('確定刪除此工作？（附件一併刪除）')) return
                                void run(() => deleteProjectScheduleItem(projectId, item.id))
                              }}
                              className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-red-600 ring-1 ring-red-100"
                            >
                              刪
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2 space-y-1 text-sm text-zinc-600">
                      <div>{formatHkRange(startsAt, endsAt)}</div>
                      {item.location ? <div>地點：{item.location}</div> : null}
                      {item.notes ? (
                        <div className="whitespace-pre-wrap text-zinc-700">{item.notes}</div>
                      ) : null}
                    </div>

                    <AttachmentPanel
                      attachments={item.attachments}
                      canEdit={canEdit}
                      uploading={uploading}
                      uploadStatus={statusForItem}
                      pending={pending}
                      onUpload={(files) => void onUpload(item.id, files)}
                      onDelete={(attachmentId) =>
                        void run(() =>
                          deleteScheduleItemAttachment(projectId, item.id, attachmentId)
                        )
                      }
                    />
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </section>
  )
}
