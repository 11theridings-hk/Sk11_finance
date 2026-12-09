'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createPaymentBatch } from '@/app/actions/finance'
import { formatHkd, roundMoney } from '@/lib/money'

export type PaymentBatchProjectOption = {
  projectId: string
  code: string
  title: string
  remaining: number
  installments: Array<{
    id: string
    label: string
    remaining: number
    dueDateLabel: string
  }>
}

function todayHkInput() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' })
}

export default function PaymentBatchForm({
  projects,
  payerCustomerId,
  payerCompanyName,
}: {
  projects: PaymentBatchProjectOption[]
  payerCustomerId?: string | null
  payerCompanyName?: string | null
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'fifo' | 'manual'>('fifo')
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(projects.filter((p) => p.remaining > 0).map((p) => p.projectId))
  )
  const [splits, setSplits] = useState<Record<string, string>>({})
  const [amount, setAmount] = useState('')

  const selectedProjects = useMemo(
    () => projects.filter((p) => selected.has(p.projectId)),
    [projects, selected]
  )

  const openTotal = useMemo(
    () => roundMoney(selectedProjects.reduce((s, p) => s + p.remaining, 0)),
    [selectedProjects]
  )

  const openInstallments = useMemo(
    () =>
      selectedProjects.flatMap((p) =>
        p.installments
          .filter((i) => i.remaining > 0)
          .map((i) => ({ ...i, projectCode: p.code }))
      ),
    [selectedProjects]
  )

  const manualSum = useMemo(() => {
    return roundMoney(
      openInstallments.reduce((s, i) => s + (Number(splits[i.id]) || 0), 0)
    )
  }, [openInstallments, splits])

  function toggleProject(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function fillFifoSuggestion() {
    const target = roundMoney(Number(amount))
    if (!(target > 0)) return
    let left = target
    const next: Record<string, string> = {}
    for (const i of openInstallments) {
      if (left <= 0) {
        next[i.id] = ''
        continue
      }
      const take = roundMoney(Math.min(i.remaining, left))
      next[i.id] = take > 0 ? String(take) : ''
      left = roundMoney(left - take)
    }
    setSplits(next)
    setMode('manual')
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPending(true)
    setError('')
    try {
      const fd = new FormData(e.currentTarget)
      fd.set('mode', mode)
      fd.set('amount', amount)
      if (payerCustomerId) fd.set('payerCustomerId', payerCustomerId)
      if (payerCompanyName) fd.set('payerCompanyName', payerCompanyName)
      for (const id of selected) fd.append('projectId', id)
      if (mode === 'manual') {
        for (const i of openInstallments) {
          const v = roundMoney(Number(splits[i.id]) || 0)
          if (v > 0) {
            fd.append('receivableId', i.id)
            fd.append('splitAmount', String(v))
          }
        }
      }
      await createPaymentBatch(fd)
      router.refresh()
      setAmount('')
      setSplits({})
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存失敗')
    } finally {
      setPending(false)
    }
  }

  if (projects.length === 0) {
    return <p className="text-sm text-zinc-500">沒有可分拆的項目應收。</p>
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-4 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-500">實收金額（HKD）</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 px-3 py-2.5"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-500">收款日期</span>
          <input
            name="paidAt"
            type="date"
            required
            defaultValue={todayHkInput()}
            className="w-full rounded-xl border border-zinc-200 px-3 py-2.5"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-500">方法</span>
          <input name="method" className="w-full rounded-xl border border-zinc-200 px-3 py-2.5" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-500">備註</span>
          <input name="note" className="w-full rounded-xl border border-zinc-200 px-3 py-2.5" />
        </label>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            分拆至項目（所選尚欠 {formatHkd(openTotal)}）
          </h3>
        </div>
        <ul className="space-y-2">
          {projects.map((p) => (
            <li key={p.projectId} className="rounded-xl border border-zinc-200 px-3 py-2">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={selected.has(p.projectId)}
                  onChange={() => toggleProject(p.projectId)}
                  disabled={p.remaining <= 0}
                />
                <span>
                  <span className="font-medium">
                    {p.code} · {p.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-zinc-500">
                    尚欠 {formatHkd(p.remaining)}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={mode === 'fifo'}
              onChange={() => setMode('fifo')}
            />
            自動 FIFO（所選項目、最早到期優先）
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={mode === 'manual'}
              onChange={() => setMode('manual')}
            />
            人手分拆期數
          </label>
        </div>
        {mode === 'manual' ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={fillFifoSuggestion}
              className="text-xs font-semibold text-zinc-800 underline"
            >
              按金額預填 FIFO 建議
            </button>
            <ul className="space-y-2">
              {openInstallments.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs">
                    {i.projectCode} · {i.label}
                    {i.dueDateLabel !== '—' ? ` · ${i.dueDateLabel}` : ''}
                    <span className="text-zinc-500">（尚欠 {formatHkd(i.remaining)}）</span>
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={splits[i.id] || ''}
                    onChange={(e) =>
                      setSplits((prev) => ({ ...prev, [i.id]: e.target.value }))
                    }
                    className="w-28 rounded-lg border border-zinc-200 px-2 py-1.5"
                  />
                </li>
              ))}
            </ul>
            <p className="text-xs text-zinc-500">
              分拆合計 {formatHkd(manualSum)}
              {amount ? `／實收 ${formatHkd(Number(amount) || 0)}` : ''}
            </p>
          </div>
        ) : (
          <p className="text-xs text-zinc-500">
            儲存後由最早到期期數起扣，直至用完實收金額。
          </p>
        )}
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={pending || selected.size === 0}
        className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? '處理中…' : '確認分拆入帳'}
      </button>
    </form>
  )
}
