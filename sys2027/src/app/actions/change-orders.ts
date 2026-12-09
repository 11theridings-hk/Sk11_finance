'use server'

import { revalidatePath } from 'next/cache'
import type { ChangeOrderType, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/auth'
import { requireCapability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import { roundMoney } from '@/lib/money'
import { nextChangeOrderNumber, type ChangeOrderTypeValue } from '@/lib/change-orders'
import { resolveChangeOrderTerms } from '@/lib/change-order-defaults'
import { enqueueNotify, notifyFinanceStaff } from '@/lib/reminders/event-notify'
import { formatHkd } from '@/lib/money'
import { requireModule } from '@/lib/modules'

function parseLines(formData: FormData) {
  const raw = String(formData.get('linesJson') || '[]')
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('明細格式錯誤')
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('請至少加一行明細')
  }
  return parsed.map((row, index) => {
    const r = row as { description?: string; amount?: number }
    const description = String(r.description || '').trim()
    const amount = roundMoney(Math.abs(Number(r.amount) || 0))
    if (!description) throw new Error(`第 ${index + 1} 行請填說明`)
    if (amount <= 0) throw new Error(`第 ${index + 1} 行金額須大於 0`)
    return { description, amount, sortOrder: index + 1 }
  })
}

function parseType(formData: FormData): ChangeOrderTypeValue {
  const t = String(formData.get('type') || 'ADD').toUpperCase()
  if (t === 'ADD' || t === 'OMIT' || t === 'CHANGE') return t
  throw new Error('後加單類型無效')
}

/**
 * +delta → new OTHER receivable
 * −delta → reduce unpaid capacity from newest receivables first
 */
async function applyDeltaToReceivables(
  tx: Prisma.TransactionClient,
  projectId: string,
  delta: number,
  label: string
) {
  const amount = roundMoney(delta)
  if (amount === 0) return

  if (amount > 0) {
    await tx.receivable.create({
      data: {
        projectId,
        kind: 'OTHER',
        label,
        amount,
        status: 'DUE',
      },
    })
    return
  }

  let remaining = roundMoney(Math.abs(amount))
  const receivables = await tx.receivable.findMany({
    where: { projectId },
    orderBy: { createdAt: 'desc' },
  })
  const unpaid = roundMoney(
    receivables.reduce((s, r) => s + Math.max(0, r.amount - r.paidAmount), 0)
  )

  for (const row of receivables) {
    if (remaining <= 0) break
    const reducible = roundMoney(Math.max(0, row.amount - row.paidAmount))
    if (reducible <= 0) continue
    const cut = roundMoney(Math.min(reducible, remaining))
    const nextAmount = roundMoney(row.amount - cut)
    let status = row.status
    if (nextAmount <= 0 && row.paidAmount <= 0) status = 'WAIVED'
    else if (row.paidAmount >= nextAmount && nextAmount > 0) status = 'PAID'
    else if (row.paidAmount > 0) status = 'PARTIAL'

    await tx.receivable.update({
      where: { id: row.id },
      data: {
        amount: Math.max(nextAmount, row.paidAmount),
        status,
        notes: [row.notes, `減單調整 −${cut.toFixed(2)}（${label}）`].filter(Boolean).join('\n'),
      },
    })
    remaining = roundMoney(remaining - cut)
  }

  if (remaining > 0.009) {
    throw new Error(`減單超過可調減應收（目前未收約 $${unpaid.toFixed(2)}），請調低後再確認`)
  }
}

export async function createChangeOrder(projectId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'manageQuotes')

  const project = await prisma.project.findUnique({ where: { id: projectId } })
  if (!project) throw new Error('項目不存在')

  const type = parseType(formData)
  const title = String(formData.get('title') || '').trim()
  const description = String(formData.get('description') || '').trim() || null
  const remarks = String(formData.get('remarks') || '').trim() || null
  if (!title) throw new Error('請填寫後加單標題')

  const lines = parseLines(formData)
  const linesSum = roundMoney(lines.reduce((s, l) => s + l.amount, 0))

  let amountDelta: number
  if (type === 'ADD') amountDelta = linesSum
  else if (type === 'OMIT') amountDelta = -linesSum
  else {
    const raw = String(formData.get('changeAmount') || '').trim()
    if (raw === '' || !Number.isFinite(Number(raw))) {
      throw new Error('變更類型請填「金額增減」（可負數）')
    }
    amountDelta = roundMoney(Number(raw))
    if (amountDelta === 0) throw new Error('變更金額不可為 0')
  }

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  const terms = resolveChangeOrderTerms(
    String(formData.get('terms') || ''),
    company?.defaultChangeOrderTerms
  )

  const count = await prisma.changeOrder.count({ where: { projectId } })
  const number = nextChangeOrderNumber(count)

  const created = await prisma.changeOrder.create({
    data: {
      projectId,
      number,
      type: type as ChangeOrderType,
      title,
      description,
      terms,
      remarks,
      amountDelta,
      createdById: session.userId,
      lines: {
        create: lines.map((l) => ({
          sortOrder: l.sortOrder,
          description: l.description,
          amountDelta: type === 'OMIT' ? -l.amount : type === 'CHANGE' && amountDelta < 0 ? -l.amount : l.amount,
        })),
      },
    },
  })

  await writeAudit({
    entityType: 'ChangeOrder',
    entityId: created.id,
    projectId,
    action: 'CREATE',
    summary: `建立後加單 ${number}：${title}（${amountDelta >= 0 ? '+' : ''}${amountDelta}）`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `co:create:${created.id}`,
      headline: `【新增後加單】${project.code} ${number}`,
      lines: [`${title} · ${formatHkd(amountDelta)}`],
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
      projectId,
    })
  )

  revalidatePath(`/projects/${projectId}`)
  return created.id
}

export async function confirmChangeOrder(projectId: string, changeOrderId: string) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'manageQuotes')

  const order = await prisma.changeOrder.findFirst({
    where: { id: changeOrderId, projectId },
  })
  if (!order) throw new Error('後加單不存在')
  if (order.status !== 'PENDING') throw new Error('只有待確認的後加單可以確認')

  await prisma.$transaction(async (tx) => {
    await applyDeltaToReceivables(
      tx,
      projectId,
      order.amountDelta,
      `後加單 ${order.number}：${order.title}`
    )
    await tx.changeOrder.update({
      where: { id: changeOrderId },
      data: { status: 'CONFIRMED', confirmedAt: new Date() },
    })
  })

  await writeAudit({
    entityType: 'ChangeOrder',
    entityId: changeOrderId,
    projectId,
    action: 'CONFIRM',
    summary: `確認後加單 ${order.number}（${order.amountDelta >= 0 ? '+' : ''}${order.amountDelta}）`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `co:confirm:${changeOrderId}`,
      headline: `【後加單確認】${order.number} ${order.title}`,
      lines: [`金額變動 ${formatHkd(order.amountDelta)} · 已確認`],
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
      projectId,
    })
  )

  revalidatePath(`/projects/${projectId}`)
}

/** Update title/description/terms/remarks on a PENDING change order. */
export async function updateChangeOrderContent(
  projectId: string,
  changeOrderId: string,
  formData: FormData
) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'manageQuotes')

  const order = await prisma.changeOrder.findFirst({
    where: { id: changeOrderId, projectId },
  })
  if (!order) throw new Error('後加單不存在')
  if (order.status !== 'PENDING') throw new Error('已確認／作廢的後加單不可再改內容')

  const title = String(formData.get('title') || '').trim()
  const description = String(formData.get('description') || '').trim() || null
  const terms = String(formData.get('terms') || '').trim() || null
  const remarks = String(formData.get('remarks') || '').trim() || null
  if (!title) throw new Error('請填寫後加單標題')
  if (!terms) throw new Error('請填寫變更條款')

  await prisma.changeOrder.update({
    where: { id: changeOrderId },
    data: { title, description, terms, remarks },
  })

  await writeAudit({
    entityType: 'ChangeOrder',
    entityId: changeOrderId,
    projectId,
    action: 'UPDATE',
    summary: `更新後加單內容 ${order.number}`,
    actorId: session.userId,
  })

  revalidatePath(`/projects/${projectId}`)
  revalidatePath(`/projects/${projectId}/change-orders/${changeOrderId}/print`)
}

export async function voidChangeOrder(projectId: string, changeOrderId: string) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'manageQuotes')

  const order = await prisma.changeOrder.findFirst({
    where: { id: changeOrderId, projectId },
  })
  if (!order) throw new Error('後加單不存在')
  if (order.status !== 'PENDING') throw new Error('只有待確認的後加單可以作廢')

  await prisma.changeOrder.update({
    where: { id: changeOrderId },
    data: { status: 'VOID' },
  })

  await writeAudit({
    entityType: 'ChangeOrder',
    entityId: changeOrderId,
    projectId,
    action: 'VOID',
    summary: `作廢後加單 ${order.number}`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `co:void:${changeOrderId}`,
      headline: `【後加單作廢】${order.number} ${order.title}`,
      lines: ['後加單已作廢（封存／取消）'],
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
      projectId,
    })
  )

  revalidatePath(`/projects/${projectId}`)
}
