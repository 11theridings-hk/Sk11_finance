'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { voidLedgerEntry } from '@/app/actions/finance'

export default function LedgerVoidButton({
  ledgerEntryId,
  disabled,
  compact,
}: {
  ledgerEntryId: string
  disabled?: boolean
  /** Smaller control for dense rows */
  compact?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPending(true)
    setError('')
    try {
      const fd = new FormData(e.currentTarget)
      await voidLedgerEntry(ledgerEntryId, fd)
      setOpen(false)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '撤銷失敗')
    } finally {
      setPending(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled || pending}
        onClick={() => {
          setError('')
          setOpen(true)
        }}
        className={
          compact
            ? 'rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 disabled:opacity-50'
            : 'rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-800 disabled:opacity-50'
        }
      >
        撤銷
      </button>
    )
  }

  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs"
    >
      <p className="font-medium text-amber-950">
        撤銷後此帳目不再計入盈虧／應收應付（紀錄保留，不可還原）。
      </p>
      <label className="block">
        <span className="mb-1 block text-zinc-600">原因（可選）</span>
        <input
          name="voidReason"
          maxLength={200}
          placeholder="例如：重複入帳、金額錯誤"
          className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm"
          disabled={pending}
        />
      </label>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {pending ? '撤銷中…' : '確認撤銷'}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setOpen(false)}
          className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700"
        >
          取消
        </button>
      </div>
    </form>
  )
}
