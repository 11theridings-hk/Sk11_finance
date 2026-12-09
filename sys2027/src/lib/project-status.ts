import type { ProjectStatus } from '@prisma/client'
import { roundMoney } from '@/lib/money'

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  ACTIVE: '進行中',
  ON_HOLD: '暫停',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}

/** List filter: default open = ACTIVE + ON_HOLD (not archived). */
export type ProjectListFilter = 'open' | 'completed' | 'cancelled' | 'all'

export const PROJECT_LIST_FILTERS: Array<{ id: ProjectListFilter; label: string }> = [
  { id: 'open', label: '進行中' },
  { id: 'completed', label: '已完成' },
  { id: 'cancelled', label: '已取消' },
  { id: 'all', label: '全部' },
]

export function parseProjectListFilter(raw: string | null | undefined): ProjectListFilter {
  const v = String(raw || '').trim()
  if (v === 'completed' || v === 'cancelled' || v === 'all' || v === 'open') return v
  return 'open'
}

export function projectStatusesForFilter(filter: ProjectListFilter): ProjectStatus[] | null {
  if (filter === 'open') return ['ACTIVE', 'ON_HOLD']
  if (filter === 'completed') return ['COMPLETED']
  if (filter === 'cancelled') return ['CANCELLED']
  return null
}

export type CompletionSnapshot = {
  workTotal: number
  workDone: number
  workComplete: boolean
  receivableRemaining: number
  receivablesSettled: boolean
  pendingChangeOrders: number
  readyToComplete: boolean
  blockers: string[]
}

/** Suggest COMPLETED when work done + AR settled; pending COs are soft warnings. */
export function evaluateProjectCompletion(input: {
  scheduleItems: Array<{ completedAt: Date | null }>
  receivables: Array<{ amount: number; paidAmount: number; status: string }>
  changeOrders: Array<{ status: string }>
}): CompletionSnapshot {
  const workTotal = input.scheduleItems.length
  const workDone = input.scheduleItems.filter((i) => i.completedAt).length
  const workComplete = workTotal === 0 || workDone === workTotal

  const openReceivables = input.receivables.filter((r) => r.status !== 'WAIVED')
  const receivableRemaining = roundMoney(
    openReceivables.reduce((s, r) => s + Math.max(0, r.amount - r.paidAmount), 0)
  )
  const receivablesSettled = receivableRemaining <= 0

  const pendingChangeOrders = input.changeOrders.filter((c) => c.status === 'PENDING').length

  const blockers: string[] = []
  if (!workComplete) {
    blockers.push(`尚有 ${workTotal - workDone} 項工作未完成`)
  }
  if (!receivablesSettled) {
    blockers.push(`應收尚欠未清`)
  }
  if (pendingChangeOrders > 0) {
    blockers.push(`有 ${pendingChangeOrders} 張後加單待確認`)
  }

  const readyToComplete = workComplete && receivablesSettled

  return {
    workTotal,
    workDone,
    workComplete,
    receivableRemaining,
    receivablesSettled,
    pendingChangeOrders,
    readyToComplete,
    blockers,
  }
}

export function isArchivedStatus(status: ProjectStatus) {
  return status === 'COMPLETED' || status === 'CANCELLED'
}
