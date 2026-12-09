'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createLedgerEntry } from '@/app/actions/finance'
import {
  LedgerPendingAttachments,
  uploadLedgerAttachments,
} from '@/components/LedgerAttachmentFields'
import {
  CATEGORY_PATH_SEP,
  MAX_CATEGORY_DEPTH,
  RECEIVABLE_INCOME_CATEGORY,
  categoryImpliesReducesReceivable,
  childrenAtPath,
  joinCategoryPath,
  type LedgerCategoryNode,
} from '@/lib/ledger-categories'
import { prepareScheduleUploads } from '@/lib/media/client-webp'

export type LedgerProjectOption = { id: string; code: string; title: string }

function todayHkInput() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' })
}

function fieldClass(ai?: boolean) {
  return [
    'w-full rounded-xl border px-3 py-2.5',
    ai ? 'border-amber-300 bg-amber-50' : 'border-zinc-200 bg-white',
  ].join(' ')
}

export default function LedgerEntryForm({
  projects,
  incomeCategoryTree,
  expenseCategoryTree,
  defaultProjectId = '',
  lockProject = false,
  defaultType = 'EXPENSE',
  lockType = false,
  aiModuleActive = true,
  onCreated,
}: {
  projects: LedgerProjectOption[]
  incomeCategoryTree: LedgerCategoryNode[]
  expenseCategoryTree: LedgerCategoryNode[]
  /** Pre-select project when opened from a project page. */
  defaultProjectId?: string
  /** When true, always link this project (no company toggle). */
  lockProject?: boolean
  defaultType?: 'INCOME' | 'EXPENSE'
  /** Lock type selector (e.g. finance income/expense tabs). */
  lockType?: boolean
  /** Company AI entitlement — show OCR affordance but block calls when false. */
  aiModuleActive?: boolean
  onCreated?: () => void
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [type, setType] = useState<'INCOME' | 'EXPENSE'>(defaultType)
  /** Selected names at each level (index 0 = L1). */
  const [pathParts, setPathParts] = useState<string[]>([])
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayHkInput())
  const [note, setNote] = useState('')
  const [aiFilled, setAiFilled] = useState<{
    amount?: boolean
    date?: boolean
    note?: boolean
  }>({})
  const [linkProject, setLinkProject] = useState(Boolean(defaultProjectId) || lockProject)
  const [reducesReceivable, setReducesReceivable] = useState(false)
  const [isPayable, setIsPayable] = useState(false)
  const [attachments, setAttachments] = useState<
    Array<{ key: string; file: File; displayName: string }>
  >([])

  const tree = useMemo(
    () => (type === 'INCOME' ? incomeCategoryTree : expenseCategoryTree),
    [type, incomeCategoryTree, expenseCategoryTree]
  )

  const category = joinCategoryPath(pathParts)
  const selectedNodeChildren = childrenAtPath(tree, pathParts)
  const atLeaf =
    pathParts.length > 0 &&
    (selectedNodeChildren.length === 0 || pathParts.length >= MAX_CATEGORY_DEPTH)

  const projectLinked = lockProject || linkProject
  const showReduce = type === 'INCOME' && projectLinked
  const showPayable = type === 'EXPENSE'

  useEffect(() => {
    if (type === 'INCOME' && categoryImpliesReducesReceivable(category)) {
      setReducesReceivable(true)
    }
  }, [type, category])

  function onTypeChange(next: 'INCOME' | 'EXPENSE') {
    setType(next)
    setPathParts([])
    setReducesReceivable(false)
    setIsPayable(false)
  }

  function onLevelChange(levelIndex: number, value: string) {
    const next = pathParts.slice(0, levelIndex)
    if (value) next.push(value)
    setPathParts(next)
  }

  function levelOptions(levelIndex: number): LedgerCategoryNode[] {
    if (levelIndex === 0) return tree
    return childrenAtPath(tree, pathParts.slice(0, levelIndex))
  }

  async function runOcrOnFiles(files: File[]) {
    const candidate = files.find(
      (f) =>
        f.type.startsWith('image/') ||
        f.type === 'application/pdf' ||
        /\.(png|jpe?g|webp|pdf)$/i.test(f.name)
    )
    if (!candidate) return

    if (!aiModuleActive) {
      setError('「AI」板塊尚未開通，無法自動辨識收據；請人手填寫。')
      setStatus('')
      return
    }

    setStatus('AI 辨識收據中…')
    setError('')
    try {
      const prepared = await prepareScheduleUploads([candidate], (msg) =>
        setStatus(`AI 辨識：${msg}`)
      )
      const first = prepared[0]
      if (!first?.dataBase64) {
        setStatus('')
        return
      }

      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 30000)
      let res: Response
      try {
        res = await fetch('/api/finance/ledger-ocr', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dataBase64: first.dataBase64,
            mimeType: first.mimeType,
            hintType: type,
          }),
          signal: controller.signal,
        })
      } finally {
        window.clearTimeout(timer)
      }

      const json = (await res.json()) as {
        ok?: boolean
        error?: string
        amount?: number | null
        date?: string | null
        note?: string | null
      }
      if (!res.ok || !json.ok) {
        setStatus('')
        setError(json.error || 'AI 辨識未能完成，請人手填寫')
        return
      }

      const nextAi = { ...aiFilled }
      if (json.amount && json.amount > 0) {
        setAmount(String(json.amount))
        nextAi.amount = true
      }
      if (json.date && /^\d{4}-\d{2}-\d{2}$/.test(json.date)) {
        setDate(json.date)
        nextAi.date = true
      }
      if (json.note?.trim()) {
        setNote((prev) => {
          const summary = json.note!.trim()
          if (!prev.trim()) return summary
          if (prev.includes(summary)) return prev
          return `${prev.trim()}；${summary}`.slice(0, 280)
        })
        nextAi.note = true
      }
      setAiFilled(nextAi)
      setStatus('已用 AI 填入可識別欄位（琥珀色），請核對後儲存')
    } catch (err) {
      setStatus('')
      if (err instanceof Error && err.name === 'AbortError') {
        setError('AI 辨識逾時，請人手填寫')
      } else {
        setError(err instanceof Error ? err.message : 'AI 辨識失敗')
      }
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPending(true)
    setError('')
    setStatus('')
    try {
      const fd = new FormData(e.currentTarget)
      fd.set('type', type)
      if (!atLeaf) throw new Error('請選至末端分類（或新增子分類後再入帳）')
      fd.set('category', category)
      fd.set('amount', amount)
      fd.set('date', date)
      fd.set('note', note)
      fd.set('linkProject', linkProject || lockProject ? '1' : '0')
      fd.set('reducesReceivable', showReduce && reducesReceivable ? '1' : '0')
      fd.set('isPayable', showPayable && isPayable ? '1' : '0')
      setStatus('儲存入帳…')
      const entryId = await createLedgerEntry(fd)
      if (attachments.length > 0) {
        await uploadLedgerAttachments(entryId, attachments, setStatus)
      }
      e.currentTarget.reset()
      setType(defaultType)
      setPathParts([])
      setAmount('')
      setDate(todayHkInput())
      setNote('')
      setAiFilled({})
      setLinkProject(Boolean(defaultProjectId) || lockProject)
      setReducesReceivable(false)
      setIsPayable(false)
      setAttachments([])
      setStatus('')
      router.refresh()
      onCreated?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存失敗')
      setStatus('')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-500">類型</span>
          {lockType ? (
            <>
              <input type="hidden" name="type" value={type} />
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 font-medium text-zinc-800">
                {type === 'INCOME' ? '收入' : '支出'}
              </div>
            </>
          ) : (
            <select
              name="type"
              required
              value={type}
              onChange={(e) => onTypeChange(e.target.value as 'INCOME' | 'EXPENSE')}
              className="w-full rounded-xl border border-zinc-200 px-3 py-2.5"
            >
              <option value="EXPENSE">支出</option>
              <option value="INCOME">收入</option>
            </select>
          )}
        </label>
        <div className="block sm:col-span-1">
          <span className="mb-1 block text-xs text-zinc-500">
            分類（必填 · 最多 {MAX_CATEGORY_DEPTH} 層 · {type === 'INCOME' ? '收入' : '支出'}）
          </span>
          <input type="hidden" name="category" value={atLeaf ? category : ''} />
          <div className="space-y-2">
            {Array.from({ length: MAX_CATEGORY_DEPTH }).map((_, levelIndex) => {
              const options = levelOptions(levelIndex)
              const show =
                levelIndex === 0 ||
                (pathParts.length >= levelIndex &&
                  childrenAtPath(tree, pathParts.slice(0, levelIndex)).length > 0)
              if (!show || options.length === 0) return null
              const value = pathParts[levelIndex] || ''
              return (
                <select
                  key={`cat-l${levelIndex}`}
                  value={value}
                  onChange={(e) => onLevelChange(levelIndex, e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2.5"
                  required={levelIndex === 0}
                >
                  <option value="">{`選擇第 ${levelIndex + 1} 層`}</option>
                  {options.map((opt) => (
                    <option key={opt.name} value={opt.name}>
                      {opt.name}
                      {(opt.children || []).length > 0 ? ' ›' : ''}
                    </option>
                  ))}
                </select>
              )
            })}
          </div>
          {pathParts.length > 0 ? (
            <p className="mt-1 text-[11px] text-zinc-500">
              已選：{pathParts.join(CATEGORY_PATH_SEP)}
              {!atLeaf ? '（請繼續選下一層至末端）' : ''}
            </p>
          ) : null}
        </div>
        <label className="block">
          <span className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
            金額（HKD）
            {aiFilled.amount ? (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                AI
              </span>
            ) : null}
          </span>
          <input
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value)
              setAiFilled((s) => ({ ...s, amount: false }))
            }}
            className={fieldClass(aiFilled.amount)}
          />
        </label>
        <label className="block">
          <span className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
            日期
            {aiFilled.date ? (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                AI
              </span>
            ) : null}
          </span>
          <input
            name="date"
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setAiFilled((s) => ({ ...s, date: false }))
            }}
            className={fieldClass(aiFilled.date)}
          />
        </label>
      </div>

      {!lockProject ? (
        <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={linkProject}
              onChange={(e) => setLinkProject(e.target.checked)}
            />
            <span>關聯項目（勾選後納入該項目結算；不勾＝公司恆常）</span>
          </label>
          {linkProject ? (
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">項目</span>
              <select
                name="projectId"
                required={linkProject}
                defaultValue={defaultProjectId}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2.5"
              >
                <option value="">選擇項目</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : (
        <input type="hidden" name="projectId" value={defaultProjectId} />
      )}

      {showReduce ? (
        <label className="flex items-start gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={reducesReceivable}
            onChange={(e) => setReducesReceivable(e.target.checked)}
          />
          <span>
            沖減項目應收（先進先出）
            <span className="mt-0.5 block text-xs text-zinc-500">
              由最早到期期數起自動計入已收。分類「{RECEIVABLE_INCOME_CATEGORY}」會自動勾選。勿與同一筆「登記收款」重複。
            </span>
          </span>
        </label>
      ) : null}

      {showPayable ? (
        <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-3">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={isPayable}
              onChange={(e) => setIsPayable(e.target.checked)}
            />
            <span>
              標記為應付款
              <span className="mt-0.5 block text-xs text-zinc-500">
                仍計入項目／公司盈虧；會列入應付清單，付清後上傳憑證並標為已付才移除。
              </span>
            </span>
          </label>
          {isPayable ? (
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-zinc-500">應付到期日（可選）</span>
              <input
                name="payableDueDate"
                type="date"
                className="w-full rounded-xl border border-zinc-200 px-3 py-2.5"
              />
            </label>
          ) : null}
        </div>
      ) : null}

      <label className="block">
        <span className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
          備註
          {aiFilled.note ? (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              AI 摘要
            </span>
          ) : null}
        </span>
        <input
          name="note"
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
            setAiFilled((s) => ({ ...s, note: false }))
          }}
          className={fieldClass(aiFilled.note)}
          placeholder="商戶／品項等 AI 摘要會寫在這裡"
        />
      </label>

      <LedgerPendingAttachments
        pending={attachments}
        onChange={setAttachments}
        disabled={pending}
        onFilesAdded={(files) => void runOcrOnFiles(files)}
      />

      <p className="text-xs text-zinc-500">
        {lockProject
          ? '已關聯本項目。客戶款可選收入＋「沖減項目應收」，或用「登記收款」指定某一期。'
          : '勾選關聯項目＝納入該項目結算；沖減應收會按到期日由早到晚扣期數。'}{' '}
        附件同工作施工圖（PDF／圖→WebP）
        {aiModuleActive
          ? '；琥珀色欄位為 AI 建議，儲存前請核對。'
          : '。「AI」板塊未開通時不會自動辨識收據，請人手填寫。'}
      </p>

      {status ? <p className="text-xs text-amber-800">{status}</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? '處理中…' : '儲存入帳'}
      </button>
    </form>
  )
}
