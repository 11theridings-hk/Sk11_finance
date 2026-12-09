'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { markLedgerPayablePaid } from '@/app/actions/finance'
import {
  LedgerPendingAttachments,
  uploadLedgerAttachments,
} from '@/components/LedgerAttachmentFields'
import LedgerVoidButton from '@/components/LedgerVoidButton'
import { formatHkd } from '@/lib/money'
import type { OpenPayableRow } from '@/lib/accounts-payable'

function todayHkInput() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' })
}

export default function FinancePayablesPanel({
  items,
  total,
  canManage,
  title = '應付款',
  emptyLabel = '目前沒有未付應付款',
}: {
  items: OpenPayableRow[]
  total: number
  canManage: boolean
  title?: string
  emptyLabel?: string
}) {
  const router = useRouter()
  const [payingId, setPayingId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [proofFiles, setProofFiles] = useState<
    Array<{ key: string; file: File; displayName: string }>
  >([])

  async function onMarkPaid(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault()
    setPending(true)
    setError('')
    setStatus('')
    try {
      const fd = new FormData(e.currentTarget)
      setStatus('標記已付…')
      await markLedgerPayablePaid(id, fd)
      if (proofFiles.length > 0) {
        const prefixed = proofFiles.map((p) => ({
          ...p,
          displayName: p.displayName.startsWith('支付憑證')
            ? p.displayName
            : `支付憑證 · ${p.displayName}`,
        }))
        await uploadLedgerAttachments(id, prefixed, setStatus)
      }
      setPayingId(null)
      setProofFiles([])
      setStatus('')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存失敗')
      setStatus('')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">{title}</h2>
          <p className="mt-1 text-xs text-zinc-500">
            已入帳但尚未付清的支出。付清後上傳支付憑證並標為已付，即自本清單移除（盈虧仍保留該筆支出）。
          </p>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            未付合計
          </div>
          <div className="text-lg font-semibold text-zinc-900">{formatHkd(total)}</div>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">{emptyLabel}</p>
      ) : (
        <ul className="mt-3 divide-y divide-zinc-100 text-sm">
          {items.map((row) => {
            const paying = payingId === row.id
            return (
              <li key={row.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-medium text-zinc-900">
                      {row.category || '支出'}
                      {row.project ? (
                        <>
                          {' · '}
                          <Link href={`/projects/${row.project.id}`} className="underline">
                            {row.project.code}
                          </Link>
                        </>
                      ) : (
                        ' · 公司恆常'
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-500">
                      入帳 {row.dateLabel}
                      {row.dueDateLabel !== '—' ? ` · 到期 ${row.dueDateLabel}` : ''}
                      {row.createdByName ? ` · ${row.createdByName}` : ''}
                      {row.note ? ` · ${row.note}` : ''}
                      {row.attachmentCount > 0 ? ` · 附件 ${row.attachmentCount}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="font-semibold text-zinc-900">{formatHkd(row.amount)}</div>
                    {canManage ? (
                      <>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => {
                            setError('')
                            setProofFiles([])
                            setPayingId(paying ? null : row.id)
                          }}
                          className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-800"
                        >
                          {paying ? '取消' : '標為已付'}
                        </button>
                        {!paying ? <LedgerVoidButton ledgerEntryId={row.id} compact /> : null}
                      </>
                    ) : null}
                  </div>
                </div>

                {paying ? (
                  <form
                    onSubmit={(e) => void onMarkPaid(e, row.id)}
                    className="space-y-2 rounded-xl bg-zinc-50 p-3"
                  >
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block text-xs">
                        <span className="mb-1 block text-zinc-500">付款日期</span>
                        <input
                          name="paidAt"
                          type="date"
                          required
                          defaultValue={todayHkInput()}
                          className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="block text-xs">
                        <span className="mb-1 block text-zinc-500">付款備註</span>
                        <input
                          name="payablePaidNote"
                          className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                          placeholder="例如轉帳參考號"
                        />
                      </label>
                    </div>
                    <LedgerPendingAttachments
                      pending={proofFiles}
                      onChange={setProofFiles}
                      disabled={pending}
                    />
                    <p className="text-[11px] text-zinc-500">建議上傳支付憑證（收據／銀行截圖）。</p>
                    {status ? <p className="text-xs text-amber-800">{status}</p> : null}
                    {error ? <p className="text-sm text-red-600">{error}</p> : null}
                    <button
                      type="submit"
                      disabled={pending}
                      className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {pending ? '處理中…' : '確認已付'}
                    </button>
                  </form>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
