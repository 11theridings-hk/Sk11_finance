'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import { formatHkd, roundMoney } from '@/lib/money'
import { prepareScheduleUploads } from '@/lib/media/client-webp'
import {
  DEFAULT_INSTALLMENTS,
  addInstallmentBeforeFinal,
  applyRemainder,
  installmentPercentTotal,
  removeInstallment,
  resyncAmountsFromPercents,
  setInstallmentAmount,
  setInstallmentLabel,
  setInstallmentPercent,
  type InstallmentRow,
} from '@/lib/installments'

export type QuoteFormLine = {
  description: string
  quantity: number
  unitPrice: number
  /** Amber highlight: drafted from scope OCR (cleared on edit). */
  fromAi?: boolean
}

export type QuoteFormInstallment = {
  label: string
  percent: number
  amount?: number
}

/** Avoid sticky leading 0 in controlled numeric fields (e.g. 024000). */
function displayNumber(value: number, emptyWhenZero = true) {
  if (!Number.isFinite(value)) return ''
  if (emptyWhenZero && value === 0) return ''
  return String(value)
}

function parseNumberInput(raw: string) {
  const cleaned = raw.replace(/[^\d.]/g, '')
  if (!cleaned || cleaned === '.') return 0
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}

type CustomerOption = {
  id: string
  name: string
  phone: string | null
  companyName?: string | null
}

type StaffOption = {
  id: string
  name: string
  email: string
  phoneDigits: string | null
  role: string
}

type Props = {
  action: (formData: FormData) => Promise<void>
  submitLabel: string
  initial?: {
    title?: string
    notes?: string | null
    terms?: string | null
    paymentMethod?: string | null
    /** YYYY-MM-DD（香港日曆日） */
    workDate?: string | null
    location?: string | null
    customerId?: string | null
    customerName?: string
    customerPhone?: string
    customerCompany?: string
    ownerId?: string | null
    lines?: QuoteFormLine[]
    installments?: QuoteFormInstallment[]
  }
  customers?: CustomerOption[]
  staff?: StaffOption[]
  defaultOwnerId?: string
  defaultTerms?: string | null
  defaultPaymentMethod?: string | null
}

export default function QuoteForm({
  action,
  submitLabel,
  initial,
  customers = [],
  staff = [],
  defaultOwnerId,
  defaultTerms,
  defaultPaymentMethod,
  aiModuleActive = true,
}: Props & { aiModuleActive?: boolean }) {
  const [title, setTitle] = useState(initial?.title || '')
  const [notes, setNotes] = useState(initial?.notes || '')
  const [terms, setTerms] = useState(initial?.terms || defaultTerms || '')
  const [paymentMethod, setPaymentMethod] = useState(
    initial?.paymentMethod || defaultPaymentMethod || ''
  )
  const [ownerId, setOwnerId] = useState(
    initial?.ownerId || defaultOwnerId || staff[0]?.id || ''
  )
  const [customerId, setCustomerId] = useState(initial?.customerId || '')
  const [customerName, setCustomerName] = useState(initial?.customerName || '')
  const [customerPhone, setCustomerPhone] = useState(initial?.customerPhone || '')
  const [customerCompany, setCustomerCompany] = useState(initial?.customerCompany || '')
  const [workDate, setWorkDate] = useState(initial?.workDate || '')
  const [location, setLocation] = useState(initial?.location || '')
  const selectedOwner = staff.find((s) => s.id === ownerId)
  const [lines, setLines] = useState<QuoteFormLine[]>(
    initial?.lines?.length
      ? initial.lines
      : [{ description: '', quantity: 1, unitPrice: 0 }]
  )
  const [installments, setInstallments] = useState<InstallmentRow[]>(() =>
    applyRemainder(
      initial?.installments?.length
        ? initial.installments.map((item) => ({
            label: item.label,
            percent: item.percent,
            amount: item.amount ?? 0,
          }))
        : DEFAULT_INSTALLMENTS,
      0
    )
  )
  const [error, setError] = useState('')
  const [ocrStatus, setOcrStatus] = useState('')
  const [ocrWarnings, setOcrWarnings] = useState<string[]>([])
  const [ocrBusy, setOcrBusy] = useState(false)
  const [ocrMode, setOcrMode] = useState<'append' | 'replace'>('append')
  const [ocrPasteText, setOcrPasteText] = useState('')
  const [ocrSuccessHint, setOcrSuccessHint] = useState('')
  const [pending, startTransition] = useTransition()

  const total = useMemo(
    () =>
      roundMoney(
        lines.reduce(
          (sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0),
          0
        )
      ),
    [lines]
  )

  useEffect(() => {
    // Quote total changed: keep head percentages, refresh amounts + remainder.
    setInstallments((prev) => resyncAmountsFromPercents(prev, total))
  }, [total])

  const percentSum = useMemo(() => installmentPercentTotal(installments), [installments])
  const percentOk = Math.abs(percentSum - 100) <= 0.05
  const remainderOk = installments.length > 0 && (installments[installments.length - 1]?.amount ?? 0) >= -0.01

  function updateLine(index: number, patch: Partial<QuoteFormLine>) {
    setLines((prev) =>
      prev.map((line, i) =>
        i === index ? { ...line, ...patch, fromAi: patch.fromAi ?? false } : line
      )
    )
  }

  async function runScopeOcr(files: File[], pasteOverride?: string) {
    if (!aiModuleActive) {
      setError('「AI」板塊尚未開通，無法自動拆解工程範圍；請人手輸入明細。')
      return
    }
    const pasted = (pasteOverride ?? ocrPasteText).trim()
    if (!files.length && !pasted) {
      setError('請貼上 WhatsApp／清單文字，或上載截圖／PDF')
      return
    }
    setOcrBusy(true)
    setError('')
    setOcrWarnings([])
    setOcrSuccessHint('')
    setOcrStatus(files.length ? '轉檔中…' : 'AI 拆解文字…')
    try {
      let pages: Array<{ dataBase64: string; mimeType: string }> = []
      if (files.length) {
        const prepared = await prepareScheduleUploads(
          files,
          (msg) => setOcrStatus(`轉檔：${msg}`),
          {
            maxEdge: 2000,
            jpegQuality: 0.88,
            skipCompressUnderBytes: 2.5 * 1024 * 1024,
          }
        )
        pages = prepared.slice(0, 4)
        if (!pages.length && !pasted) throw new Error('轉檔失敗：沒有可辨識頁面')
      }

      setOcrStatus(
        pages.length
          ? `AI 抄錄＋拆解工程範圍（${pages.length} 頁${pasted ? '＋文字' : ''}）…`
          : 'AI 拆解貼上文字…'
      )
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 120000)
      let res: Response
      try {
        res = await fetch('/api/quotes/scope-ocr', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: pasted || undefined,
            files: pages.map((p) => ({
              dataBase64: p.dataBase64,
              mimeType: p.mimeType,
            })),
          }),
          signal: controller.signal,
        })
      } finally {
        window.clearTimeout(timer)
      }

      const json = (await res.json()) as {
        ok?: boolean
        error?: string
        detail?: string
        title?: string | null
        notes?: string | null
        workDate?: string | null
        location?: string | null
        lines?: Array<{
          description?: string
          quantity?: number
          unitPrice?: number
        }>
        warnings?: string[]
        partial?: boolean
      }
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'AI 拆解失敗')
      }

      const drafted: QuoteFormLine[] = (json.lines || [])
        .map((row) => ({
          description: String(row.description || '').trim(),
          quantity: Number(row.quantity) > 0 ? Number(row.quantity) : 1,
          unitPrice: Number(row.unitPrice) > 0 ? Number(row.unitPrice) : 0,
          fromAi: true,
        }))
        .filter((row) => row.description)

      const warnList = json.warnings || []
      setOcrWarnings(warnList)

      // Always apply title／notes／site even when lines are empty (e.g. only venue／times).
      if (json.title?.trim() && !title.trim()) {
        setTitle(json.title.trim())
      }
      if (json.notes?.trim()) {
        setNotes((prev) => {
          const add = json.notes!.trim()
          if (!prev.trim()) return add
          if (prev.includes(add)) return prev
          return `${prev.trim()}\n${add}`.slice(0, 800)
        })
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(json.workDate || '').trim()) && !workDate.trim()) {
        setWorkDate(String(json.workDate).trim())
      }
      if (json.location?.trim() && !location.trim()) {
        setLocation(json.location.trim())
      }

      if (!drafted.length) {
        setOcrStatus('')
        setOcrSuccessHint(
          json.title || json.notes
            ? '已填入標題／備註；未見分項工程，請人手加明細或補貼項目清單'
            : ''
        )
        setError(
          json.title || json.notes
            ? ''
            : warnList.length
              ? '未能拆出工程明細（見下方提醒）。可再補項目清單，或人手輸入。'
              : '未能拆出工程明細，請補貼項目清單或人手輸入'
        )
        return
      }

      setLines((prev) => {
        const hasReal = prev.some((l) => l.description.trim())
        if (ocrMode === 'replace' || !hasReal) return drafted
        const cleaned = prev.filter((l) => l.description.trim())
        return [...cleaned, ...drafted]
      })

      const pendingPrice = drafted.filter((l) => !(l.unitPrice > 0)).length
      setOcrSuccessHint(
        [
          `已匯入 ${drafted.length} 行 AI 草稿`,
          pendingPrice ? `（${pendingPrice} 行價錢待填）` : '',
          warnList.length ? ` · ${warnList.length} 則提醒` : '',
        ].join('')
      )

      setOcrStatus('')
    } catch (err) {
      setOcrStatus('')
      setOcrSuccessHint('')
      if (err instanceof Error && err.name === 'AbortError') {
        setError('AI 拆解逾時，請貼文字／縮減頁數或人手輸入')
      } else {
        setError(err instanceof Error ? err.message : 'AI 拆解失敗')
      }
    } finally {
      setOcrBusy(false)
    }
  }

  function onCustomerPick(id: string) {
    setCustomerId(id)
    const found = customers.find((c) => c.id === id)
    if (found) {
      setCustomerName(found.name)
      setCustomerPhone(found.phone || '')
      setCustomerCompany(found.companyName || '')
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    if (!percentOk || !remainderOk) {
      setError(
        !remainderOk
          ? '前幾期合計已超過報價總額，請調低百分比或金額'
          : `付款期數百分比合計須為 100%（目前 ${percentSum}%）`
      )
      return
    }
    const formData = new FormData(e.currentTarget)
    formData.set(
      'linesJson',
      JSON.stringify(
        lines.map((line) => ({
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
        }))
      )
    )
    formData.set('installmentsJson', JSON.stringify(applyRemainder(installments, total)))
    startTransition(async () => {
      try {
        await action(formData)
      } catch (err) {
        if (isRedirectError(err)) throw err
        setError(err instanceof Error ? err.message : '儲存失敗')
      }
    })
  }

  const inputClass =
    'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base outline-none focus:border-zinc-900 sm:text-sm'

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="grid gap-4">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            報價標題
          </label>
          <input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
            required
            placeholder="地點+內容簡述（如 中環海濱-舞台搭建）"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            本公司負責人
          </label>
          <select
            name="ownerId"
            value={ownerId}
            onChange={(e) => setOwnerId(e.target.value)}
            className={inputClass}
            required
          >
            {staff.length === 0 ? <option value="">（尚無用戶）</option> : null}
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.role}
                {s.phoneDigits ? ` · ${s.phoneDigits}` : ''}
              </option>
            ))}
          </select>
          {selectedOwner ? (
            <p className="mt-1 text-xs text-zinc-500">
              文件顯示：{selectedOwner.name}
              {selectedOwner.phoneDigits ? `／${selectedOwner.phoneDigits}` : ''}
              ／{selectedOwner.email}
            </p>
          ) : null}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            客戶聯絡人（可選）
          </label>
          <select value={customerId} onChange={(e) => onCustomerPick(e.target.value)} className={inputClass}>
            <option value="">新聯絡人／手填</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.companyName ? `${c.companyName} · ${c.name}` : c.name}
              </option>
            ))}
          </select>
          <input type="hidden" name="customerId" value={customerId} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              聯絡人姓名
            </label>
            <input
              name="customerName"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className={inputClass}
              placeholder="姓名"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              電話
            </label>
            <input
              name="customerPhone"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className={inputClass}
              placeholder="8529xxxxxxx"
              inputMode="tel"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            公司名稱
          </label>
          <input
            name="customerCompany"
            value={customerCompany}
            onChange={(e) => setCustomerCompany(e.target.value)}
            className={inputClass}
            placeholder="客戶公司"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              施工日期
            </label>
            <input
              type="date"
              name="workDate"
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              施工地點
            </label>
            <input
              name="location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className={inputClass}
              placeholder="場館／場地"
            />
          </div>
        </div>
        <p className="text-xs text-zinc-500">
          施工日期與地點屬整張報價；接受後會寫入項目工作排程，方便按日／場地派工。
        </p>
      </div>

      <div
        className={`space-y-2 rounded-xl border border-dashed p-3 ${
          aiModuleActive
            ? 'border-amber-200 bg-amber-50/40'
            : 'border-zinc-200 bg-zinc-50'
        }`}
      >
        <div>
          <div
            className={`text-xs font-semibold ${
              aiModuleActive ? 'text-amber-900' : 'text-zinc-700'
            }`}
          >
            由文件／WhatsApp 拆解工程（AI 草稿）
            {!aiModuleActive ? ' · 未開通' : ''}
          </div>
          <p
            className={`mt-0.5 text-[11px] ${
              aiModuleActive ? 'text-amber-800/80' : 'text-zinc-500'
            }`}
          >
            {aiModuleActive
              ? '可貼文字、上載截圖／PDF（最多 4 張），或兩者一齊。活動工程口語（pipe drape、panel 台、括號價錢）可拆。單價無明示則為 0（價錢待填），儲存前請核對。'
              : '此為付費 AI 功能預覽。開通「AI」板塊後即可自動拆解工程範圍；現可人手輸入明細。'}
          </p>
        </div>
        <textarea
          value={ocrPasteText}
          onChange={(e) => setOcrPasteText(e.target.value)}
          disabled={ocrBusy || pending || !aiModuleActive}
          rows={4}
          className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 disabled:opacity-60"
          placeholder="可貼 WhatsApp／清單文字（多則訊息可一次貼埋）…"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={ocrBusy || pending || !aiModuleActive || !ocrPasteText.trim()}
            onClick={() => void runScopeOcr([])}
            className="rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {ocrBusy ? '辨識中…' : '用文字拆解'}
          </button>
          <label
            className={`relative inline-flex cursor-pointer items-center overflow-hidden rounded-lg border border-zinc-900 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900 ${
              ocrBusy || pending || !aiModuleActive ? 'pointer-events-none opacity-50' : ''
            }`}
          >
            <span>{ocrBusy ? '辨識中…' : '上載截圖／PDF'}</span>
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/jpg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
              multiple
              disabled={ocrBusy || pending || !aiModuleActive}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onChange={(e) => {
                const picked = Array.from(e.target.files || [])
                e.target.value = ''
                if (!picked.length) return
                void runScopeOcr(picked)
              }}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-zinc-600">
          <label className="inline-flex items-center gap-1.5">
            <input
              type="radio"
              name="ocrMode"
              checked={ocrMode === 'append'}
              onChange={() => setOcrMode('append')}
              disabled={ocrBusy}
            />
            附加到現有明細
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="radio"
              name="ocrMode"
              checked={ocrMode === 'replace'}
              onChange={() => setOcrMode('replace')}
              disabled={ocrBusy}
            />
            取代全部明細
          </label>
        </div>
        {ocrStatus ? <p className="text-xs text-amber-900">{ocrStatus}</p> : null}
        {ocrSuccessHint ? (
          <p className="text-xs font-medium text-emerald-800">{ocrSuccessHint}</p>
        ) : null}
        {ocrWarnings.length ? (
          <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-900/90">
            {ocrWarnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : null}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">明細行</label>
          <button
            type="button"
            onClick={() =>
              setLines((prev) => [...prev, { description: '', quantity: 1, unitPrice: 0 }])
            }
            className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-700"
          >
            加一行
          </button>
        </div>
        <div className="space-y-3">
          {lines.map((line, index) => (
            <div
              key={index}
              className={`space-y-2 rounded-xl border p-3 ${
                line.fromAi
                  ? 'border-amber-300 bg-amber-50'
                  : 'border-zinc-100 bg-zinc-50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {line.fromAi ? (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      AI 草稿
                    </span>
                    {!(Number(line.unitPrice) > 0) ? (
                      <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800">
                        價錢待填
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-[10px] text-zinc-400"> </span>
                )}
              </div>
              <input
                value={line.description}
                onChange={(e) => updateLine(index, { description: e.target.value })}
                className={inputClass}
                placeholder="工作項目說明"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={displayNumber(line.quantity, false)}
                  onChange={(e) =>
                    updateLine(index, { quantity: parseNumberInput(e.target.value) })
                  }
                  onFocus={(e) => e.currentTarget.select()}
                  className={inputClass}
                  placeholder="數量"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={displayNumber(line.unitPrice)}
                  onChange={(e) =>
                    updateLine(index, { unitPrice: parseNumberInput(e.target.value) })
                  }
                  onFocus={(e) => e.currentTarget.select()}
                  className={inputClass}
                  placeholder="單價"
                />
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                  className="rounded-xl text-sm font-semibold text-red-600"
                  disabled={lines.length <= 1}
                >
                  刪除
                </button>
              </div>
              <div className="text-right text-xs text-zinc-500">
                小計 {formatHkd((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 text-right text-sm font-semibold text-zinc-900">合計 {formatHkd(total)}</div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          備註／項目詳情 Remarks / Project Details
        </label>
        <textarea
          name="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className={`${inputClass} bg-zinc-50`}
          placeholder="顯示於報價單付款期數上方（項目詳情、現場安排等）"
        />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            付款期數 Payment Schedule
          </label>
          <button
            type="button"
            onClick={() => setInstallments((prev) => addInstallmentBeforeFinal(prev, total))}
            className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-700"
          >
            加一期
          </button>
        </div>
        <p className="mb-3 text-xs text-zinc-500">
          可填百分比或金額，另一欄會自動計算；最後一期（尾期）自動顯示餘額，通常只需改名稱。
        </p>
        <div className="space-y-3">
          {installments.map((item, index) => {
            const isFinal = index === installments.length - 1
            return (
              <div
                key={index}
                className={`space-y-2 rounded-xl border p-3 ${
                  isFinal ? 'border-emerald-200 bg-emerald-50/60' : 'border-zinc-100 bg-zinc-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    value={item.label}
                    onChange={(e) =>
                      setInstallments((prev) => setInstallmentLabel(prev, index, e.target.value))
                    }
                    className={inputClass}
                    placeholder={isFinal ? '尾期名稱（如：完工／尾數）' : '期數名稱（如：訂金）'}
                  />
                  {!isFinal ? (
                    <button
                      type="button"
                      onClick={() =>
                        setInstallments((prev) => removeInstallment(prev, index, total))
                      }
                      className="shrink-0 px-2 text-sm font-semibold text-red-600"
                      disabled={installments.length <= 1}
                    >
                      刪
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-800">
                      尾期／餘額
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={displayNumber(item.percent)}
                      onChange={(e) =>
                        setInstallments((prev) =>
                          setInstallmentPercent(prev, index, parseNumberInput(e.target.value), total)
                        )
                      }
                      onFocus={(e) => e.currentTarget.select()}
                      className={inputClass}
                      placeholder="%"
                      readOnly={isFinal}
                      disabled={isFinal}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">
                      %
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={displayNumber(item.amount)}
                      onChange={(e) =>
                        setInstallments((prev) =>
                          setInstallmentAmount(prev, index, parseNumberInput(e.target.value), total)
                        )
                      }
                      onFocus={(e) => e.currentTarget.select()}
                      className={inputClass}
                      placeholder="金額"
                      readOnly={isFinal}
                      disabled={isFinal}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">
                      HKD
                    </span>
                  </div>
                </div>
                {isFinal ? (
                  <p className="text-xs text-emerald-800">
                    自動餘額 {formatHkd(item.amount)}（{item.percent}%）
                  </p>
                ) : null}
              </div>
            )
          })}
        </div>
        <div
          className={`mt-3 text-sm font-semibold ${
            percentOk && remainderOk ? 'text-emerald-700' : 'text-amber-700'
          }`}
        >
          份額合計 {percentSum}%{' '}
          {percentOk && remainderOk ? '✓ 完整' : '（尾期須為非負，合計 100%）'}
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          條款及細則 Terms &amp; Conditions
        </label>
        <textarea
          name="terms"
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
          rows={4}
          className={`${inputClass} text-[13px] leading-5`}
          placeholder="工程範圍、保固、工期、責任條款等（文件上以較細字顯示）"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          付款方法
        </label>
        <textarea
          name="paymentMethod"
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value)}
          rows={3}
          className={inputClass}
          placeholder="銀行轉帳資料、支票抬頭等"
        />
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={pending || !percentOk || !remainderOk}
        className="w-full rounded-xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto"
      >
        {pending ? '儲存中…' : submitLabel}
      </button>
    </form>
  )
}
