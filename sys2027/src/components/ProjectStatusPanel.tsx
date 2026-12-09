'use client'

import { useState, useTransition } from 'react'
import type { ProjectStatus } from '@prisma/client'
import { updateProjectStatus } from '@/app/actions/projects'
import {
  PROJECT_STATUS_LABELS,
  type CompletionSnapshot,
} from '@/lib/project-status'
import { formatHkd } from '@/lib/money'

export default function ProjectStatusPanel({
  projectId,
  status,
  canManageStatus,
  completion,
}: {
  projectId: string
  status: ProjectStatus
  canManageStatus: boolean
  completion: CompletionSnapshot
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')

  function setStatus(next: ProjectStatus, confirmMsg?: string) {
    if (confirmMsg && !window.confirm(confirmMsg)) return
    setError('')
    startTransition(async () => {
      try {
        const fd = new FormData()
        fd.set('status', next)
        await updateProjectStatus(projectId, fd)
      } catch (err) {
        setError(err instanceof Error ? err.message : '更新失敗')
      }
    })
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">項目狀態</h2>
          <p className="mt-1 text-xs text-zinc-500">
            已確認項目不提供刪除；完結／取消即封存，可在列表「已完成／已取消」找回。
          </p>
        </div>
        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-700">
          {PROJECT_STATUS_LABELS[status]}
        </span>
      </div>

      <ul className="mt-3 space-y-1 text-sm text-zinc-600">
        <li>
          工作：{completion.workDone}/{completion.workTotal || 0}
          {completion.workComplete ? ' · 已全部完成' : ' · 未完成'}
        </li>
        <li>
          應收尚欠：{formatHkd(completion.receivableRemaining)}
          {completion.receivablesSettled ? ' · 已結清' : ''}
        </li>
        {completion.pendingChangeOrders > 0 ? (
          <li className="text-amber-800">待確認後加單：{completion.pendingChangeOrders} 張</li>
        ) : null}
      </ul>

      {status === 'ACTIVE' || status === 'ON_HOLD' ? (
        completion.readyToComplete ? (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            系統建議：工作已完成且應收已結清，可標為「已完成」封存。
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
            尚未符合自動建議完結條件
            {completion.blockers.length ? `：${completion.blockers.join('；')}` : '。'}
            仍可由財務員／管理員人手變更狀態。
          </div>
        )
      ) : null}

      {canManageStatus ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {status !== 'ACTIVE' ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => setStatus('ACTIVE', '將項目重開為「進行中」？')}
              className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-zinc-700 ring-1 ring-zinc-200 disabled:opacity-50"
            >
              重開進行中
            </button>
          ) : null}
          {status !== 'ON_HOLD' && (status === 'ACTIVE' || status === 'COMPLETED') ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => setStatus('ON_HOLD', '將項目標為「暫停」？')}
              className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-zinc-700 ring-1 ring-zinc-200 disabled:opacity-50"
            >
              暫停
            </button>
          ) : null}
          {status !== 'COMPLETED' ? (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                setStatus(
                  'COMPLETED',
                  completion.readyToComplete
                    ? '確認標為「已完成」並移出進行中列表？'
                    : `尚未完全符合建議條件（${completion.blockers.join('；') || '—'}）。仍要標為已完成？`
                )
              }
              className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              標為已完成
            </button>
          ) : null}
          {status !== 'CANCELLED' ? (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                setStatus('CANCELLED', '確認取消此項目？資料會保留，可在「已取消」列表查看。')
              }
              className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-red-600 ring-1 ring-red-100 disabled:opacity-50"
            >
              取消項目
            </button>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-xs text-zinc-500">狀態變更僅限財務員／管理員。</p>
      )}

      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </section>
  )
}
