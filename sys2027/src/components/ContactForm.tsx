'use client'

import { useState, useTransition } from 'react'
import { isRedirectError } from 'next/dist/client/components/redirect-error'

type Props = {
  action: (formData: FormData) => Promise<void>
  submitLabel: string
  initial?: {
    name?: string
    companyName?: string | null
    title?: string | null
    phone?: string | null
    email?: string | null
    address?: string | null
    taxId?: string | null
    note?: string | null
  }
}

export default function ContactForm({ action, submitLabel, initial }: Props) {
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const inputClass =
    'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base outline-none focus:border-zinc-900 sm:text-sm'

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const formData = new FormData(e.currentTarget)
    startTransition(async () => {
      try {
        await action(formData)
      } catch (err) {
        if (isRedirectError(err)) throw err
        setError(err instanceof Error ? err.message : '儲存失敗')
      }
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      {[
        { name: 'name', label: '聯絡人姓名', required: true, value: initial?.name },
        { name: 'companyName', label: '公司名稱', value: initial?.companyName || '' },
        { name: 'title', label: '職銜', value: initial?.title || '' },
        { name: 'phone', label: '電話', value: initial?.phone || '', inputMode: 'tel' as const },
        { name: 'email', label: '電郵', value: initial?.email || '', type: 'email' },
        { name: 'taxId', label: '商業登記／稅號', value: initial?.taxId || '' },
      ].map((field) => (
        <div key={field.name}>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {field.label}
          </label>
          <input
            name={field.name}
            defaultValue={field.value}
            required={field.required}
            type={field.type || 'text'}
            inputMode={field.inputMode}
            className={inputClass}
          />
        </div>
      ))}
      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          地址
        </label>
        <textarea name="address" defaultValue={initial?.address || ''} rows={2} className={inputClass} />
      </div>
      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          備註
        </label>
        <textarea name="note" defaultValue={initial?.note || ''} rows={2} className={inputClass} />
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto"
      >
        {pending ? '儲存中…' : submitLabel}
      </button>
    </form>
  )
}
