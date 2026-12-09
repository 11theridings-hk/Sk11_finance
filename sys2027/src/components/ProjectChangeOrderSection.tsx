'use client'

import { useMemo, useState, type FormEvent } from 'react'
import CollapsibleCreatePanel from '@/components/CollapsibleCreatePanel'
import {
  confirmChangeOrder,
  createChangeOrder,
  updateChangeOrderContent,
  voidChangeOrder,
} from '@/app/actions/change-orders'
import {
  CHANGE_ORDER_TYPES,
  changeOrderStatusLabel,
  changeOrderTypeLabel,
} from '@/lib/change-orders'
import { DEFAULT_CHANGE_ORDER_TERMS } from '@/lib/change-order-defaults'
import { formatHkd, roundMoney } from '@/lib/money'

export type ChangeOrderLineView = {
  id: string
  description: string
  amountDelta: number
}

export type ChangeOrderView = {
  id: string
  number: string
  type: string
  status: string
  title: string
  description: string | null
  terms: string | null
  remarks: string | null
  amountDelta: number
  confirmedAt: string | null
  createdAt: string
  createdByName: string
  lines: ChangeOrderLineView[]
}

type DraftLine = { key: string; description: string; amount: string }

const inputClass =
  'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base sm:text-sm'

function newLine(): DraftLine {
  return { key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, description: '', amount: '' }
}

export default function ProjectChangeOrderSection({
  projectId,
  items,
  canManage,
  defaultTerms,
}: {
  projectId: string
  items: ChangeOrderView[]
  canManage: boolean
  defaultTerms?: string | null
}) {
  const initialTerms = (defaultTerms || '').trim() || DEFAULT_CHANGE_ORDER_TERMS
  const [type, setType] = useState<'ADD' | 'OMIT' | 'CHANGE'>('ADD')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [terms, setTerms] = useState(initialTerms)
  const [remarks, setRemarks] = useState('')
  const [changeAmount, setChangeAmount] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([newLine()])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const linesSum = useMemo(
    () => roundMoney(lines.reduce((s, l) => s + Math.abs(Number(l.amount) || 0), 0)),
    [lines]
  )

  const previewDelta =
    type === 'ADD' ? linesSum : type === 'OMIT' ? -linesSum : roundMoney(Number(changeAmount) || 0)

  async function run(action: () => Promise<void>) {
    setPending(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失敗')
    } finally {
      setPending(false)
    }
  }

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData()
    fd.set('type', type)
    fd.set('title', title)
    fd.set('description', description)
    fd.set('terms', terms)
    fd.set('remarks', remarks)
    if (type === 'CHANGE') fd.set('changeAmount', changeAmount)
    fd.set(
      'linesJson',
      JSON.stringify(
        lines.map((l) => ({
          description: l.description,
          amount: Math.abs(Number(l.amount) || 0),
        }))
      )
    )
    await run(async () => {
      await createChangeOrder(projectId, fd)
      setTitle('')
      setDescription('')
      setRemarks('')
      setTerms(initialTerms)
      setChangeAmount('')
      setLines([newLine()])
      setType('ADD')
    })
  }

  const createForm = (
    <form onSubmit={(e) => void onCreate(e)} className="space-y-3">
      <h3 className="text-sm font-semibold text-zinc-900">建立後加／減單</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">類型</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'ADD' | 'OMIT' | 'CHANGE')}
            className={inputClass}
          >
            {CHANGE_ORDER_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">標題</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="例如：加燈光／減舞台一段"
            className={inputClass}
          />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-zinc-500">說明（可選）</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className={inputClass}
          placeholder="客戶要求、現場變更原因…"
        />
      </label>

      {type === 'CHANGE' ? (
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">
            金額增減（正數加、負數減）
          </span>
          <input
            type="number"
            step="0.01"
            value={changeAmount}
            onChange={(e) => setChangeAmount(e.target.value)}
            required
            placeholder="例如 1500 或 -800"
            className={inputClass}
          />
        </label>
      ) : null}

      <div className="space-y-2">
        <div className="text-xs font-medium text-zinc-500">明細</div>
        {lines.map((line) => (
          <div key={line.key} className="grid gap-2 sm:grid-cols-[1fr_120px_auto]">
            <input
              value={line.description}
              onChange={(e) =>
                setLines((prev) =>
                  prev.map((l) =>
                    l.key === line.key ? { ...l, description: e.target.value } : l
                  )
                )
              }
              placeholder="項目說明"
              className={inputClass}
              required
            />
            <input
              type="number"
              min="0"
              step="0.01"
              value={line.amount}
              onChange={(e) =>
                setLines((prev) =>
                  prev.map((l) => (l.key === line.key ? { ...l, amount: e.target.value } : l))
                )
              }
              placeholder="金額"
              className={inputClass}
              required
            />
            <button
              type="button"
              disabled={lines.length <= 1}
              onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
              className="rounded-xl px-3 py-2 text-sm font-semibold text-red-600 disabled:opacity-40"
            >
              刪
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setLines((prev) => [...prev, newLine()])}
          className="text-sm font-semibold text-zinc-700 underline"
        >
          + 加一行
        </button>
      </div>

      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-zinc-500">變更條款（默認可改）</span>
        <textarea
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
          rows={6}
          required
          className={inputClass}
        />
      </label>

      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-zinc-500">備註（可選，印於 PDF）</span>
        <textarea
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          rows={2}
          className={inputClass}
          placeholder="工期／場地特別安排等"
        />
      </label>

      <p className="text-sm text-zinc-600">
        預計應收變動：{' '}
        <span
          className={`font-semibold ${previewDelta >= 0 ? 'text-emerald-700' : 'text-amber-800'}`}
        >
          {previewDelta >= 0 ? '+' : ''}
          {formatHkd(previewDelta)}
        </span>
        <span className="text-xs text-zinc-400">（確認後才生效）</span>
      </p>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto"
      >
        {pending ? '處理中…' : '建立（待確認）'}
      </button>
    </form>
  )

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">後加／減單</h2>
          <p className="mt-1 text-xs text-zinc-500">
            列表優先；有權限可撳「＋ 建立後加項」展開表單。確認後才影響應收。
          </p>
        </div>
        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">
          {items.length} 張
        </span>
      </div>

      {canManage ? (
        <div className="mt-3">
          <CollapsibleCreatePanel buttonLabel="＋ 建立後加項">{createForm}</CollapsibleCreatePanel>
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">尚無後加單。</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((item) => {
            const isEditing = editingId === item.id
            return (
              <li key={item.id} className="rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-3">
                {isEditing && canManage ? (
                  <form
                    className="space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const fd = new FormData(e.currentTarget)
                      void run(async () => {
                        await updateChangeOrderContent(projectId, item.id, fd)
                        setEditingId(null)
                      })
                    }}
                  >
                    <input
                      name="title"
                      required
                      defaultValue={item.title}
                      className={inputClass}
                      placeholder="標題"
                    />
                    <textarea
                      name="description"
                      rows={2}
                      defaultValue={item.description || ''}
                      className={inputClass}
                      placeholder="說明"
                    />
                    <textarea
                      name="terms"
                      rows={5}
                      required
                      defaultValue={item.terms || initialTerms}
                      className={inputClass}
                      placeholder="變更條款"
                    />
                    <textarea
                      name="remarks"
                      rows={2}
                      defaultValue={item.remarks || ''}
                      className={inputClass}
                      placeholder="備註（可選）"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={pending}
                        className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        儲存內容
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-zinc-700 ring-1 ring-zinc-200"
                      >
                        取消
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-zinc-500">
                          {item.number} · {changeOrderTypeLabel(item.type)} ·{' '}
                          {changeOrderStatusLabel(item.status)}
                        </div>
                        <div className="mt-0.5 font-medium text-zinc-900">{item.title}</div>
                        <div
                          className={`mt-1 text-sm font-semibold ${
                            item.amountDelta >= 0 ? 'text-emerald-700' : 'text-amber-800'
                          }`}
                        >
                          {item.amountDelta >= 0 ? '+' : ''}
                          {formatHkd(item.amountDelta)}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <a
                          href={`/projects/${projectId}/change-orders/${item.id}/print`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200"
                        >
                          PDF
                        </a>
                        <a
                          href={`/projects/${projectId}/change-orders/${item.id}/print?autodownload=1`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200"
                        >
                          下載
                        </a>
                        {canManage && item.status === 'PENDING' ? (
                          <>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => setEditingId(item.id)}
                              className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200"
                            >
                              改內容
                            </button>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() =>
                                void run(async () => {
                                  await confirmChangeOrder(projectId, item.id)
                                })
                              }
                              className="rounded-lg bg-zinc-900 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50"
                            >
                              確認
                            </button>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => {
                                if (!window.confirm('確定作廢此後加單？')) return
                                void run(async () => {
                                  await voidChangeOrder(projectId, item.id)
                                })
                              }}
                              className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-red-600 ring-1 ring-red-100 disabled:opacity-50"
                            >
                              作廢
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                    {item.description ? (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-600">{item.description}</p>
                    ) : null}
                    <ul className="mt-2 space-y-1 text-sm text-zinc-600">
                      {item.lines.map((line) => (
                        <li key={line.id} className="flex justify-between gap-3">
                          <span>{line.description}</span>
                          <span className="shrink-0 font-medium">{formatHkd(line.amountDelta)}</span>
                        </li>
                      ))}
                    </ul>
                    {item.terms ? (
                      <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs text-zinc-500">
                        條款：{item.terms}
                      </p>
                    ) : null}
                    <p className="mt-2 text-xs text-zinc-400">
                      {new Date(item.createdAt).toLocaleString('zh-HK', {
                        timeZone: 'Asia/Hong_Kong',
                      })}{' '}
                      · {item.createdByName}
                      {item.confirmedAt
                        ? ` · 確認於 ${new Date(item.confirmedAt).toLocaleString('zh-HK', {
                            timeZone: 'Asia/Hong_Kong',
                          })}`
                        : ''}
                    </p>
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
