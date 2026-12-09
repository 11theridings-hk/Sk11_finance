'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/auth'
import { can, requireCanCreateLedger, requireCapability } from '@/lib/roles'
import { voidLedgerEntryInTx } from '@/lib/ledger-void'
import { writeAudit } from '@/lib/audit'
import { formatHkd, roundMoney } from '@/lib/money'
import { enqueueNotify, notifyFinanceStaff } from '@/lib/reminders/event-notify'
import {
  categoryImpliesReducesReceivable,
  parseLedgerCategoryForType,
} from '@/lib/ledger-categories'
import {
  applyCollectionAcrossProjects,
  applyCollectionToReceivablesFifo,
} from '@/lib/receivable-allocation'
import { createPaymentWithLedger } from '@/lib/payment-ledger'
import { recordPaymentForActor } from '@/lib/receivable-payments'
import { parseHkDateInput, requireHkDateInput } from '@/lib/hk-date-input'
import {
  displayCompanyName,
  normalizeCompanyName,
} from '@/lib/customer-ar'
import type { LedgerType, ReceivableStatus } from '@prisma/client'
import { requireModule } from '@/lib/modules'

function receivableStatusAfterPaid(amount: number, paidAmount: number): ReceivableStatus {
  if (paidAmount <= 0) return 'DUE'
  if (paidAmount + 0.009 >= amount) return 'PAID'
  return 'PARTIAL'
}

function revalidateFinancePaths(projectId?: string | null) {
  revalidatePath('/finance')
  revalidatePath('/finance/accounts')
  if (projectId) {
    revalidatePath(`/projects/${projectId}`)
    revalidatePath(`/projects/${projectId}/payment-notice/print`)
    revalidatePath(`/projects/${projectId}/finance-report/print`)
  }
}

function revalidateCustomerArPaths(opts: {
  customerId?: string | null
  companyName?: string | null
  projectIds?: string[]
}) {
  revalidatePath('/finance')
  revalidatePath('/finance/accounts')
  if (opts.customerId) {
    revalidatePath(`/finance/accounts/contact/${opts.customerId}`)
    revalidatePath(`/contacts/${opts.customerId}`)
  }
  if (opts.companyName) {
    revalidatePath(
      `/finance/accounts/company/${encodeURIComponent(normalizeCompanyName(opts.companyName))}`
    )
  }
  for (const projectId of opts.projectIds || []) {
    revalidateFinancePaths(projectId)
  }
}

export async function updateReceivableDueDate(
  projectId: string,
  receivableId: string,
  dueDateRaw: string | null
) {
  const session = await requireSession()
  await requireModule('finance')
  requireCapability(session, 'manageFinance')

  const existing = await prisma.receivable.findFirst({
    where: { id: receivableId, projectId },
  })
  if (!existing) throw new Error('應收不存在')

  const dueDate = parseHkDateInput(dueDateRaw)
  await prisma.receivable.update({
    where: { id: receivableId },
    data: { dueDate },
  })

  await writeAudit({
    entityType: 'Receivable',
    entityId: receivableId,
    projectId,
    action: 'DUE_DATE',
    summary: dueDate
      ? `設定應付日期：${existing.label} → ${dueDateRaw}`
      : `清除應付日期：${existing.label}`,
    actorId: session.userId,
  })

  revalidateFinancePaths(projectId)
}

/** Record a Payment against a Receivable and mirror cash into Ledger INCOME. */
export async function recordPayment(projectId: string, receivableId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('finance')
  const amount = Number(formData.get('amount'))
  await recordPaymentForActor(session, {
    projectId,
    receivableId,
    amount,
    paidAt: String(formData.get('paidAt') || ''),
    method: String(formData.get('method') || '').trim() || null,
    note: String(formData.get('note') || '').trim() || null,
  })

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { code: true, title: true },
  })
  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `payment:${projectId}:${receivableId}:${Date.now()}`,
      headline: `【登記收款】${project?.code || projectId}`,
      lines: [
        project?.title || '',
        `金額 ${formatHkd(roundMoney(amount))}`,
      ].filter(Boolean),
      linkPath: `/projects/${projectId}?tab=receivables`,
      actorName: session.name,
      projectId,
    })
  )

  revalidateFinancePaths(projectId)
}

/**
 * Record one customer lump-sum payment and split across projects/installments.
 * Form fields:
 * - amount, paidAt, method, note
 * - payerCustomerId OR payerCompanyName
 * - projectId (repeat) — projects in scope
 * - mode: fifo | manual
 * - receivableId + splitAmount (repeat) when manual
 */
export async function createPaymentBatch(formData: FormData) {
  const session = await requireSession()
  await requireModule('finance')
  requireCapability(session, 'manageFinance')

  const amount = roundMoney(Number(formData.get('amount')))
  if (!(amount > 0)) throw new Error('收款金額須大於 0')

  const paidAt = requireHkDateInput(String(formData.get('paidAt') || ''))
  const method = String(formData.get('method') || '').trim() || null
  const note = String(formData.get('note') || '').trim() || null
  const mode = String(formData.get('mode') || 'fifo').trim().toLowerCase()

  const payerCustomerId = String(formData.get('payerCustomerId') || '').trim() || null
  const payerCompanyRaw = String(formData.get('payerCompanyName') || '').trim()
  const payerCompanyName = displayCompanyName(payerCompanyRaw)

  if (!payerCustomerId && !payerCompanyName) {
    throw new Error('請指定付款聯絡人或公司名稱')
  }

  if (payerCustomerId) {
    const c = await prisma.customer.findUnique({
      where: { id: payerCustomerId },
      select: { id: true },
    })
    if (!c) throw new Error('聯絡人不存在')
  }

  const projectIds = formData
    .getAll('projectId')
    .map((v) => String(v || '').trim())
    .filter(Boolean)
  if (projectIds.length === 0) throw new Error('請選擇至少一個項目')

  const projects = await prisma.project.findMany({
    where: { id: { in: projectIds } },
    select: { id: true, code: true, customerId: true },
  })
  if (projects.length !== projectIds.length) throw new Error('部分項目不存在')

  const receivableIds = formData.getAll('receivableId').map((v) => String(v || '').trim())
  const splitAmounts = formData.getAll('splitAmount').map((v) => Number(v))
  const manual: Array<{ receivableId: string; amount: number }> = []
  if (mode === 'manual') {
    for (let i = 0; i < receivableIds.length; i++) {
      const rid = receivableIds[i]
      const amt = roundMoney(splitAmounts[i] || 0)
      if (!rid || !(amt > 0)) continue
      manual.push({ receivableId: rid, amount: amt })
    }
    const manualSum = roundMoney(manual.reduce((s, m) => s + m.amount, 0))
    if (Math.abs(manualSum - amount) > 0.009) {
      throw new Error(`分拆合計 $${manualSum.toFixed(2)} 須等於收款 $${amount.toFixed(2)}`)
    }
  }

  const batchId = await prisma.$transaction(async (tx) => {
    const batch = await tx.paymentBatch.create({
      data: {
        amount,
        paidAt,
        method,
        note,
        payerCustomerId,
        payerCompanyName,
        recordedById: session.userId,
      },
    })

    const { leftover } = await applyCollectionAcrossProjects(tx, {
      projectIds,
      amount,
      paidAt,
      method,
      note,
      recordedById: session.userId,
      batchId: batch.id,
      manual: mode === 'manual' ? manual : undefined,
      applyRemainderFifo: mode !== 'manual',
    })

    if (leftover > 0.009) {
      throw new Error(
        `分拆後尚餘 $${leftover.toFixed(2)} 無法入帳（超過所選項目未收合計）。請調低金額或改人手分拆。`
      )
    }

    return batch.id
  })

  await writeAudit({
    entityType: 'PaymentBatch',
    entityId: batchId,
    projectId: projectIds[0] || null,
    action: 'CREATE',
    summary: `客戶整筆收款 $${amount.toFixed(2)}（${mode === 'manual' ? '人手' : 'FIFO'} 分拆 ${projectIds.length} 項目）`,
    actorId: session.userId,
    payload: {
      amount,
      paidAt: paidAt.toISOString(),
      payerCustomerId,
      payerCompanyName,
      projectIds,
      mode,
    },
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `payment-batch:${batchId}`,
      headline: `【整筆收款】${formatHkd(amount)}`,
      lines: [
        payerCompanyName || payerCustomerId || '客戶款',
        `${mode === 'manual' ? '人手' : 'FIFO'} 分拆 ${projectIds.length} 項目`,
      ],
      linkPath: '/finance/accounts',
      actorName: session.name,
      projectId: projectIds[0] || null,
    })
  )

  revalidateCustomerArPaths({
    customerId: payerCustomerId,
    companyName: payerCompanyName,
    projectIds,
  })

  return batchId
}

/**
 * Create a Ledger income/expense.
 * category required; projectId optional (empty = company overhead).
 */
export async function createLedgerEntry(formData: FormData) {
  const session = await requireSession()
  await requireModule('finance')
  requireCanCreateLedger(session)

  const typeRaw = String(formData.get('type') || '').trim().toUpperCase()
  if (typeRaw !== 'INCOME' && typeRaw !== 'EXPENSE') throw new Error('請選擇收入或支出')
  const type = typeRaw as LedgerType

  const amount = roundMoney(Number(formData.get('amount')))
  if (!(amount > 0)) throw new Error('金額須大於 0')

  const date = requireHkDateInput(String(formData.get('date') || ''))
  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  const category = parseLedgerCategoryForType(formData.get('category'), type, company)
  const note = String(formData.get('note') || '').trim() || null
  const linkProject = String(formData.get('linkProject') || '').trim() === '1'
  const projectIdRaw = String(formData.get('projectId') || '').trim()

  let projectId: string | null = null
  let projectCode: string | null = null
  if (linkProject) {
    if (!projectIdRaw) throw new Error('請選擇關聯項目')
    const project = await prisma.project.findUnique({
      where: { id: projectIdRaw },
      select: { id: true, code: true },
    })
    if (!project) throw new Error('項目不存在')
    projectId = project.id
    projectCode = project.code
  }

  const wantReduce =
    formData.get('reducesReceivable') === '1' ||
    formData.get('reducesReceivable') === 'on' ||
    formData.get('reducesReceivable') === 'true' ||
    categoryImpliesReducesReceivable(category)
  const reducesReceivable = type === 'INCOME' && Boolean(projectId) && wantReduce

  if (reducesReceivable && !projectId) {
    throw new Error('沖減應收必須關聯項目')
  }

  const wantPayable =
    formData.get('isPayable') === '1' ||
    formData.get('isPayable') === 'on' ||
    formData.get('isPayable') === 'true'
  const isPayable = type === 'EXPENSE' && wantPayable
  const payableDueDate = isPayable
    ? parseHkDateInput(String(formData.get('payableDueDate') || ''))
    : null

  const entryId = await prisma.$transaction(async (tx) => {
    const entry = await tx.ledgerEntry.create({
      data: {
        type,
        date,
        amount,
        category,
        note,
        projectId,
        reducesReceivable,
        isPayable,
        payableDueDate,
        createdById: session.userId,
      },
    })

    if (reducesReceivable && projectId) {
      const { leftover } = await applyCollectionToReceivablesFifo(tx, {
        projectId,
        amount,
        paidAt: date,
        method: 'ledger',
        note: note ? `Ledger／${category}：${note}` : `Ledger／${category}`,
        recordedById: session.userId,
        existingLedgerEntryId: entry.id,
      })
      if (leftover > 0.009) {
        throw new Error(
          `沖減應收超過未收合計（多出 $${leftover.toFixed(2)}）。請調低金額或先確認期數應收。`
        )
      }
    }

    return entry.id
  })

  await writeAudit({
    entityType: 'LedgerEntry',
    entityId: entryId,
    projectId,
    action: 'CREATE',
    summary: `${type === 'INCOME' ? '收入' : '支出'} ${category} $${amount.toFixed(2)}${
      projectId ? '（掛項目）' : '（公司恆常）'
    }${reducesReceivable ? '／FIFO 沖減應收' : ''}${isPayable ? '／應付款' : ''}`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `ledger:create:${entryId}`,
      headline: `【${type === 'INCOME' ? '收入' : '支出'}入帳】${formatHkd(amount)}`,
      lines: [
        `${category}${projectCode ? ` · ${projectCode}` : ' · 公司恆常'}`,
        reducesReceivable ? '已 FIFO 沖減應收' : '',
        isPayable ? '標記應付款' : '',
      ].filter(Boolean),
      linkPath: projectId ? `/projects/${projectId}` : '/finance',
      actorName: session.name,
      projectId,
    })
  )

  revalidateFinancePaths(projectId)
  return entryId
}

/**
 * Soft-void a ledger entry (income/expense/AP/AR collection mirror).
 * Row kept for audit; excluded from all accounting maths. Linked Payments
 * are soft-voided and Receivable.paidAmount rolled back.
 */
export async function voidLedgerEntry(ledgerEntryId: string, formData?: FormData) {
  const session = await requireSession()
  await requireModule('finance')
  requireCanCreateLedger(session)

  const id = String(ledgerEntryId || '').trim()
  if (!id) throw new Error('缺少帳目')

  const existing = await prisma.ledgerEntry.findUnique({
    where: { id },
    select: {
      id: true,
      createdById: true,
      voidedAt: true,
      type: true,
      amount: true,
      category: true,
      projectId: true,
      reducesReceivable: true,
      isPayable: true,
    },
  })
  if (!existing) throw new Error('帳目不存在')
  if (existing.voidedAt) throw new Error('此帳目已撤銷')

  const isOwner = existing.createdById === session.userId
  if (!isOwner && !can(session, 'manageFinance')) {
    throw new Error('只能撤銷自己建立的帳目，或由財務／管理員撤銷')
  }

  const voidReason = formData
    ? String(formData.get('voidReason') || '').trim() || null
    : null

  const result = await prisma.$transaction((tx) =>
    voidLedgerEntryInTx(tx, {
      ledgerEntryId: id,
      voidedById: session.userId,
      voidReason,
    })
  )

  await writeAudit({
    entityType: 'LedgerEntry',
    entityId: id,
    projectId: result.projectId,
    action: 'VOID',
    summary: `撤銷${result.type === 'INCOME' ? '收入' : '支出'} ${result.category || ''} $${result.amount.toFixed(2)}${
      result.reducesReceivable ? '／回滾應收沖減' : ''
    }${result.isPayable ? '／應付款' : ''}${voidReason ? `：${voidReason}` : ''}`,
    actorId: session.userId,
    payload: {
      voidReason,
      reversedPaymentCount: result.reversedPaymentCount,
    },
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `ledger:void:${id}`,
      headline: `【撤銷入帳】${formatHkd(result.amount)}`,
      lines: [
        `${result.category || (result.type === 'INCOME' ? '收入' : '支出')}`,
        result.reducesReceivable ? '已回滾應收沖減' : '',
        voidReason || '',
      ].filter(Boolean),
      linkPath: result.projectId ? `/projects/${result.projectId}` : '/finance',
      actorName: session.name,
      projectId: result.projectId,
    })
  )

  revalidateFinancePaths(result.projectId)
  return id
}

/**
 * Mark an open accounts-payable expense as paid.
 * Caller should upload payment-proof attachments after this returns (same ledger entry).
 */
export async function markLedgerPayablePaid(ledgerEntryId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('finance')
  requireCanCreateLedger(session)

  const existing = await prisma.ledgerEntry.findUnique({ where: { id: ledgerEntryId } })
  if (!existing) throw new Error('帳目不存在')
  if (existing.voidedAt) throw new Error('此帳目已撤銷，無法標記已付')
  if (existing.type !== 'EXPENSE' || !existing.isPayable) {
    throw new Error('此筆不是應付款支出')
  }
  if (existing.payablePaidAt) throw new Error('此筆應付款已標記為已付')

  const paidAt = requireHkDateInput(String(formData.get('paidAt') || ''))
  const payablePaidNote = String(formData.get('payablePaidNote') || '').trim() || null

  await prisma.ledgerEntry.update({
    where: { id: ledgerEntryId },
    data: {
      payablePaidAt: paidAt,
      payablePaidNote,
    },
  })

  await writeAudit({
    entityType: 'LedgerEntry',
    entityId: ledgerEntryId,
    projectId: existing.projectId,
    action: 'PAYABLE_PAID',
    summary: `應付款已付：${existing.category || '支出'} $${existing.amount.toFixed(2)}`,
    actorId: session.userId,
    payload: { paidAt: paidAt.toISOString(), payablePaidNote },
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `ledger:payable-paid:${ledgerEntryId}`,
      headline: `【應付款已付】${formatHkd(existing.amount)}`,
      lines: [existing.category || '支出', payablePaidNote || ''].filter(Boolean),
      linkPath: existing.projectId ? `/projects/${existing.projectId}` : '/finance',
      actorName: session.name,
      projectId: existing.projectId,
    })
  )

  revalidateFinancePaths(existing.projectId)
}

export async function deleteLedgerAttachment(ledgerEntryId: string, attachmentId: string) {
  const session = await requireSession()
  await requireModule('finance')
  requireCanCreateLedger(session)

  const existing = await prisma.attachment.findFirst({
    where: { id: attachmentId, ledgerEntryId },
    include: {
      ledgerEntry: { select: { projectId: true, voidedAt: true } },
    },
  })
  if (!existing) throw new Error('附件不存在')
  if (existing.ledgerEntry?.voidedAt) throw new Error('此帳目已撤銷，無法刪除附件')

  await prisma.attachment.delete({ where: { id: attachmentId } })

  await writeAudit({
    entityType: 'Attachment',
    entityId: attachmentId,
    projectId: existing.ledgerEntry?.projectId ?? existing.projectId,
    action: 'DELETE',
    summary: `刪除收支附件：${existing.sourceName || existing.fileName || attachmentId}`,
    actorId: session.userId,
  })

  revalidateFinancePaths(existing.ledgerEntry?.projectId ?? existing.projectId)
}
