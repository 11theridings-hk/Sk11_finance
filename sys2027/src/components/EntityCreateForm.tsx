'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createEntity } from '@/app/actions/entities'

export default function EntityCreateForm() {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPending(true)
    setError('')
    try {
      const fd = new FormData(e.currentTarget)
      const id = await createEntity(fd)
      e.currentTarget.reset()
      router.push(`/entities/${id}`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '建立失敗')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-zinc-900">新增實體</h2>
      <p className="text-xs text-zinc-500">
        實體像獨立公司標籤。建立後請到「財務 → 分類設置」把收入／支出 L1 掛到此實體。
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs">
          <span className="mb-1 block text-zinc-500">名稱</span>
          <input
            name="name"
            required
            className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
            placeholder="例如：甲工程有限公司"
          />
        </label>
        <label className="block text-xs">
          <span className="mb-1 block text-zinc-500">短碼（可選）</span>
          <input
            name="code"
            className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
            placeholder="例如：A-CO"
          />
        </label>
      </div>
      <label className="block text-xs">
        <span className="mb-1 block text-zinc-500">備註</span>
        <input
          name="note"
          className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
          placeholder="可選"
        />
      </label>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? '建立中…' : '建立實體'}
      </button>
    </form>
  )
}
