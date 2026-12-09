'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

export default function EntityEditForm({
  action,
  initial,
}: {
  action: (formData: FormData) => Promise<void>
  initial: { name: string; code: string; note: string; status: string }
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPending(true)
    setError('')
    setOk('')
    try {
      const fd = new FormData(e.currentTarget)
      await action(fd)
      setOk('已儲存')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存失敗')
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4"
    >
      <h2 className="text-sm font-semibold text-zinc-900">實體資料</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs">
          <span className="mb-1 block text-zinc-500">名稱</span>
          <input
            name="name"
            required
            defaultValue={initial.name}
            className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
          />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block text-zinc-500">短碼</span>
          <input
            name="code"
            defaultValue={initial.code}
            className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
          />
        </label>
      </div>
      <label className="block text-xs">
        <span className="mb-1 block text-zinc-500">備註</span>
        <input
          name="note"
          defaultValue={initial.note}
          className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
        />
      </label>
      <label className="block text-xs">
        <span className="mb-1 block text-zinc-500">狀態</span>
        <select
          name="status"
          defaultValue={initial.status}
          className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
        >
          <option value="ACTIVE">使用中</option>
          <option value="ARCHIVED">已封存</option>
        </select>
      </label>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {ok ? <p className="text-sm text-emerald-700">{ok}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? '儲存中…' : '儲存'}
      </button>
    </form>
  )
}
