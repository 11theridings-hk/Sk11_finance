import { randomUUID } from 'crypto'
import type { UserRole } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { evaluateProjectCompletion } from '@/lib/project-status'
import { hkParts } from '@/lib/schedule-hub'
import { hkStartOfDay } from '@/lib/working-days'
import { scheduleKindLabel } from '@/lib/schedule'
import { appPath } from '@/lib/app-url'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import {
  dispatchWhatsAppReminder,
  listWhatsAppTargetsByRoles,
  type DigestDispatchResult,
} from './dispatch-whatsapp'

type OpenItemsSnapshot = {
  unconfirmedQuotes: Array<{ number: string; title: string; status: string; ownerId: string | null }>
  pendingChangeOrders: Array<{
    number: string
    title: string
    projectCode: string
    projectId: string
    projectOwnerId: string | null
  }>
  overdueWork: Array<{
    title: string
    kind: string
    startsAt: Date
    projectCode: string
    projectId: string
    projectOwnerId: string | null
  }>
  readyProjects: Array<{ code: string; title: string; id: string; ownerId: string | null }>
}

async function collectOpenItems(): Promise<OpenItemsSnapshot> {
  const today = hkStartOfDay(new Date())

  const [unconfirmedQuotes, pendingChangeOrders, overdueWork, openProjects] = await Promise.all([
    prisma.quote.findMany({
      where: { status: { in: ['DRAFT', 'SENT'] } },
      orderBy: { updatedAt: 'desc' },
      take: 40,
      select: { number: true, title: true, status: true, ownerId: true },
    }),
    prisma.changeOrder.findMany({
      where: {
        status: 'PENDING',
        project: { status: { in: ['ACTIVE', 'ON_HOLD'] } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 40,
      select: {
        number: true,
        title: true,
        projectId: true,
        project: { select: { code: true, ownerId: true } },
      },
    }),
    prisma.scheduleItem.findMany({
      where: {
        completedAt: null,
        startsAt: { lt: today },
        project: { status: { in: ['ACTIVE', 'ON_HOLD'] } },
      },
      orderBy: { startsAt: 'asc' },
      take: 40,
      select: {
        title: true,
        kind: true,
        startsAt: true,
        projectId: true,
        project: { select: { code: true, ownerId: true } },
      },
    }),
    prisma.project.findMany({
      where: { status: { in: ['ACTIVE', 'ON_HOLD'] } },
      take: 80,
      select: {
        id: true,
        code: true,
        title: true,
        ownerId: true,
        scheduleItems: { select: { completedAt: true } },
        receivables: { select: { amount: true, paidAmount: true, status: true } },
        changeOrders: { select: { status: true } },
      },
    }),
  ])

  const readyProjects = openProjects
    .filter((p) =>
      evaluateProjectCompletion({
        scheduleItems: p.scheduleItems,
        receivables: p.receivables,
        changeOrders: p.changeOrders,
      }).readyToComplete
    )
    .map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      ownerId: p.ownerId,
    }))

  return {
    unconfirmedQuotes,
    pendingChangeOrders: pendingChangeOrders.map((c) => ({
      number: c.number,
      title: c.title,
      projectCode: c.project.code,
      projectId: c.projectId,
      projectOwnerId: c.project.ownerId,
    })),
    overdueWork: overdueWork
      .filter((w) => w.projectId && w.project)
      .map((w) => ({
        title: w.title,
        kind: w.kind,
        startsAt: w.startsAt,
        projectCode: w.project!.code,
        projectId: w.projectId!,
        projectOwnerId: w.project!.ownerId,
      })),
    readyProjects,
  }
}

function filterForRole(snapshot: OpenItemsSnapshot, role: UserRole, userId: string): OpenItemsSnapshot {
  if (role === 'ADMIN' || role === 'FINANCE') return snapshot
  // 業務員：只睇自己負責嘅報價／項目
  return {
    unconfirmedQuotes: snapshot.unconfirmedQuotes.filter(
      (q) => q.ownerId === userId
    ),
    pendingChangeOrders: snapshot.pendingChangeOrders.filter(
      (c) => c.projectOwnerId === userId
    ),
    overdueWork: snapshot.overdueWork.filter((w) => w.projectOwnerId === userId),
    readyProjects: snapshot.readyProjects.filter((p) => p.ownerId === userId),
  }
}

function buildText(snapshot: OpenItemsSnapshot, dayKey: string) {
  const lines: string[] = [`【未完成事項日報 · ${dayKey}】`, '']

  lines.push(`未確認報價：${snapshot.unconfirmedQuotes.length}`)
  for (const q of snapshot.unconfirmedQuotes.slice(0, 8)) {
    lines.push(`· ${q.number} ${q.title}（${q.status}）`)
  }
  if (snapshot.unconfirmedQuotes.length > 8) {
    lines.push(`…另有 ${snapshot.unconfirmedQuotes.length - 8} 張`)
  }
  lines.push('')

  lines.push(`待確認後加單：${snapshot.pendingChangeOrders.length}`)
  for (const c of snapshot.pendingChangeOrders.slice(0, 8)) {
    lines.push(`· ${c.projectCode} ${c.number} ${c.title}`)
  }
  if (snapshot.pendingChangeOrders.length > 8) {
    lines.push(`…另有 ${snapshot.pendingChangeOrders.length - 8} 張`)
  }
  lines.push('')

  lines.push(`逾期未完成工作：${snapshot.overdueWork.length}`)
  for (const w of snapshot.overdueWork.slice(0, 8)) {
    const d = dayKeyFrom(w.startsAt)
    lines.push(`· ${w.projectCode} ${scheduleKindLabel(w.kind)} ${w.title}（開始 ${d}）`)
  }
  if (snapshot.overdueWork.length > 8) {
    lines.push(`…另有 ${snapshot.overdueWork.length - 8} 項`)
  }
  lines.push('')

  lines.push(`達完成條件未標完成項目：${snapshot.readyProjects.length}`)
  for (const p of snapshot.readyProjects.slice(0, 8)) {
    lines.push(`· ${p.code} ${p.title}`)
  }
  if (snapshot.readyProjects.length > 8) {
    lines.push(`…另有 ${snapshot.readyProjects.length - 8} 個`)
  }

  lines.push('', `項目：${appPath('/projects')}`, `報價：${appPath('/quotes')}`)
  return truncateWhatsAppText(lines.join('\n'))
}

function dayKeyFrom(d: Date) {
  const hp = hkParts(d)
  return `${hp.year}-${String(hp.month).padStart(2, '0')}-${String(hp.day).padStart(2, '0')}`
}

function isEmpty(snapshot: OpenItemsSnapshot) {
  return (
    !snapshot.unconfirmedQuotes.length &&
    !snapshot.pendingChangeOrders.length &&
    !snapshot.overdueWork.length &&
    !snapshot.readyProjects.length
  )
}

/**
 * Personal daily open-items report.
 * ADMIN／財務員：全站；業務員：自己負責報價／項目。
 */
export async function runOpenItemsDigestPass(opts?: { forceDigestKey?: string }) {
  const now = new Date()
  const dayKey = dayKeyFrom(now)
  const digestSuffix = opts?.forceDigestKey || dayKey
  const snapshot = await collectOpenItems()
  const targets = await listWhatsAppTargetsByRoles(['ADMIN', 'FINANCE', 'QUOTER'])

  const results: DigestDispatchResult[] = []
  let sentTargets = 0
  let skippedEmpty = 0

  for (const target of targets) {
    const scoped = filterForRole(snapshot, target.role as UserRole, target.userId)
    if (isEmpty(scoped)) {
      skippedEmpty += 1
      continue
    }
    sentTargets += 1
    results.push(
      await dispatchWhatsAppReminder({
        idempotencyKey: `open-items:digest:${digestSuffix}:${target.address}`,
        eventType: 'CUSTOM',
        targetAddress: target.address,
        text: buildText(scoped, dayKey),
      })
    )
  }

  return {
    ok: true as const,
    dayKey,
    targetCount: targets.length,
    sentTargets,
    skippedEmpty,
    counts: {
      unconfirmedQuotes: snapshot.unconfirmedQuotes.length,
      pendingChangeOrders: snapshot.pendingChangeOrders.length,
      overdueWork: snapshot.overdueWork.length,
      readyProjects: snapshot.readyProjects.length,
    },
    results,
    runId: randomUUID().slice(0, 8),
  }
}
