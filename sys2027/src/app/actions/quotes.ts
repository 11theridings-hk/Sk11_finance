'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { QuoteStatus, ReceivableKind } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/auth'
import { requireCapability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import { roundMoney } from '@/lib/money'
import { nextOrderNumber, nextProjectCode, nextQuoteNumber } from '@/lib/ids'
import {
  assertInstallmentsComplete,
  normalizeInstallments,
  type InstallmentInput,
} from '@/lib/installments'
import { resolveOwnerId } from '@/lib/staff'
import { parseHkDateInput } from '@/lib/hk-date-input'
import { enqueueNotify, notifyFinanceStaff } from '@/lib/reminders/event-notify'
import { requireModule } from '@/lib/modules'

const QUOTE_STATUS_ZH: Record<string, string> = {
  DRAFT: '草稿',
  SENT: '已送出',
  ACCEPTED: '已接受',
  REJECTED: '已拒絕',
  VOID: '已作廢',
}

export type QuoteLineInput = {
  description: string
  quantity: number
  unitPrice: number
}

function parseQuoteWorkDate(raw: FormDataEntryValue | null): Date | null {
  const s = String(raw || '').trim()
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return parseHkDateInput(s)
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

function parseLines(raw: FormDataEntryValue | null): QuoteLineInput[] {
  if (!raw || typeof raw !== 'string') return []
  try {
    const parsed = JSON.parse(raw) as Array<Partial<QuoteLineInput>>
    return parsed
      .map((line) => ({
        description: String(line.description || '').trim(),
        quantity: Number(line.quantity) || 0,
        unitPrice: Number(line.unitPrice) || 0,
      }))
      .filter((line) => line.description && line.quantity > 0)
  } catch {
    return []
  }
}

function parseInstallments(raw: FormDataEntryValue | null): InstallmentInput[] {
  if (!raw || typeof raw !== 'string') return []
  try {
    const parsed = JSON.parse(raw) as InstallmentInput[]
    return parsed.map((item) => ({
      label: String(item.label || '').trim(),
      percent: Number(item.percent) || 0,
      amount: item.amount != null ? Number(item.amount) : undefined,
    }))
  } catch {
    return []
  }
}

async function ensureCustomer(opts: {
  customerId?: string
  customerName?: string
  customerPhone?: string
  customerCompany?: string
}) {
  if (opts.customerId) {
    const existing = await prisma.customer.findUnique({ where: { id: opts.customerId } })
    if (existing) return existing.id
  }
  const name = opts.customerName?.trim()
  if (!name) return null
  const created = await prisma.customer.create({
    data: {
      name,
      phone: opts.customerPhone?.trim() || null,
      companyName: opts.customerCompany?.trim() || null,
    },
  })
  return created.id
}

function receivableKindFromLabel(label: string, index: number, total: number): ReceivableKind {
  const lower = label.toLowerCase()
  if (label.includes('訂金') || lower.includes('deposit')) return 'DEPOSIT'
  if (label.includes('尾') || label.includes('完工') || lower.includes('final')) return 'FINAL'
  if (index === 0) return 'DEPOSIT'
  if (index === total - 1) return 'FINAL'
  return 'PROGRESS'
}

export async function createQuote(formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'manageQuotes')

  const title = String(formData.get('title') || '').trim()
  const notes = String(formData.get('notes') || '').trim()
  const terms = String(formData.get('terms') || '').trim()
  const paymentMethod = String(formData.get('paymentMethod') || '').trim()
  const workDate = parseQuoteWorkDate(formData.get('workDate'))
  const location = String(formData.get('location') || '').trim() || null
  const lines = parseLines(formData.get('linesJson'))
  if (!title) throw new Error('請填寫報價標題')
  if (lines.length === 0) throw new Error('請至少新增一行明細')

  const quoteTotal = roundMoney(
    lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
  )
  const installments = normalizeInstallments(parseInstallments(formData.get('installmentsJson')), quoteTotal)
  if (installments.length === 0) throw new Error('請至少設定一期付款')
  assertInstallmentsComplete(installments)

  const customerId = await ensureCustomer({
    customerId: String(formData.get('customerId') || '') || undefined,
    customerName: String(formData.get('customerName') || ''),
    customerPhone: String(formData.get('customerPhone') || ''),
    customerCompany: String(formData.get('customerCompany') || ''),
  })

  const ownerId = await resolveOwnerId(formData.get('ownerId'), session.userId)

  const number = await nextQuoteNumber()
  const quote = await prisma.quote.create({
    data: {
      number,
      title,
      notes: notes || null,
      terms: terms || null,
      paymentMethod: paymentMethod || null,
      workDate,
      location,
      status: 'DRAFT',
      customerId,
      createdById: session.userId,
      ownerId,
      lines: {
        create: lines.map((line, index) => ({
          sortOrder: index + 1,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          amount: roundMoney(line.quantity * line.unitPrice),
        })),
      },
      installments: {
        create: installments,
      },
    },
  })

  await writeAudit({
    entityType: 'Quote',
    entityId: quote.id,
    action: 'CREATE',
    summary: `建立報價 ${quote.number}`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `quote:create:${quote.id}`,
      headline: `【新增報價】${quote.number} ${title}`,
      lines: [`合計約 ${quoteTotal.toFixed(2)}（詳見報價頁）`],
      linkPath: `/quotes/${quote.id}`,
      actorName: session.name,
    })
  )

  revalidatePath('/quotes')
  redirect(`/quotes/${quote.id}`)
}

export async function updateQuote(quoteId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'manageQuotes')

  const existing = await prisma.quote.findUnique({ where: { id: quoteId } })
  if (!existing) throw new Error('報價不存在')
  if (existing.status !== 'DRAFT' && existing.status !== 'SENT') {
    throw new Error('此狀態不可編輯')
  }

  const title = String(formData.get('title') || '').trim()
  const notes = String(formData.get('notes') || '').trim()
  const terms = String(formData.get('terms') || '').trim()
  const paymentMethod = String(formData.get('paymentMethod') || '').trim()
  const workDate = parseQuoteWorkDate(formData.get('workDate'))
  const location = String(formData.get('location') || '').trim() || null
  const lines = parseLines(formData.get('linesJson'))
  if (!title) throw new Error('請填寫報價標題')
  if (lines.length === 0) throw new Error('請至少新增一行明細')

  const quoteTotal = roundMoney(
    lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
  )
  const installments = normalizeInstallments(parseInstallments(formData.get('installmentsJson')), quoteTotal)
  if (installments.length === 0) throw new Error('請至少設定一期付款')
  assertInstallmentsComplete(installments)

  const customerId = await ensureCustomer({
    customerId: String(formData.get('customerId') || '') || undefined,
    customerName: String(formData.get('customerName') || ''),
    customerPhone: String(formData.get('customerPhone') || ''),
    customerCompany: String(formData.get('customerCompany') || ''),
  })
  const ownerId = await resolveOwnerId(
    formData.get('ownerId'),
    existing.ownerId || existing.createdById
  )

  await prisma.$transaction(async (tx) => {
    await tx.quoteLine.deleteMany({ where: { quoteId } })
    await tx.quoteInstallment.deleteMany({ where: { quoteId } })
    await tx.quote.update({
      where: { id: quoteId },
      data: {
        title,
        notes: notes || null,
        terms: terms || null,
        paymentMethod: paymentMethod || null,
        workDate,
        location,
        customerId,
        ownerId,
        lines: {
          create: lines.map((line, index) => ({
            sortOrder: index + 1,
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            amount: roundMoney(line.quantity * line.unitPrice),
          })),
        },
        installments: {
          create: installments,
        },
      },
    })
  })

  await writeAudit({
    entityType: 'Quote',
    entityId: quoteId,
    action: 'UPDATE',
    summary: `更新報價 ${existing.number}`,
    actorId: session.userId,
  })

  revalidatePath('/quotes')
  revalidatePath(`/quotes/${quoteId}`)
  redirect(`/quotes/${quoteId}`)
}

export async function setQuoteStatus(quoteId: string, status: QuoteStatus) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'manageQuotes')
  const quote = await prisma.quote.findUnique({ where: { id: quoteId } })
  if (!quote) throw new Error('報價不存在')

  if (status === 'SENT' && quote.status !== 'DRAFT') throw new Error('只有草稿可標為已送出')
  if (status === 'VOID' && quote.status === 'ACCEPTED') throw new Error('已接受報價不可作廢')
  if (status === 'REJECTED' && !['DRAFT', 'SENT'].includes(quote.status)) {
    throw new Error('此狀態不可拒絕')
  }

  await prisma.quote.update({ where: { id: quoteId }, data: { status } })
  await writeAudit({
    entityType: 'Quote',
    entityId: quoteId,
    action: 'STATUS',
    summary: `報價 ${quote.number} → ${status}`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `quote:status:${quoteId}:${status}`,
      headline: `【報價狀態】${quote.number} ${quote.title}`,
      lines: [
        `${QUOTE_STATUS_ZH[quote.status] || quote.status} → ${QUOTE_STATUS_ZH[status] || status}`,
        status === 'VOID' || status === 'REJECTED' ? '（作廢／拒絕）' : '',
      ].filter(Boolean),
      linkPath: `/quotes/${quoteId}`,
      actorName: session.name,
    })
  )

  revalidatePath('/quotes')
  revalidatePath(`/quotes/${quoteId}`)
}

/** Accept quote → create Order + Project + receivables from installments. */
export async function acceptQuote(quoteId: string, formData?: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'acceptQuotes')

  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    include: {
      lines: true,
      installments: { orderBy: { sortOrder: 'asc' } },
      order: true,
      owner: { select: { id: true, name: true } },
    },
  })
  if (!quote) throw new Error('報價不存在')
  if (quote.order) throw new Error('此報價已轉過訂單')
  if (!['DRAFT', 'SENT'].includes(quote.status)) throw new Error('此狀態不可接受')

  const total = roundMoney(quote.lines.reduce((sum, line) => sum + line.amount, 0))
  const installments =
    quote.installments.length > 0
      ? quote.installments
      : [
          { sortOrder: 1, label: '訂金', percent: 30, amount: roundMoney(total * 0.3) },
          { sortOrder: 2, label: '尾數', percent: 70, amount: roundMoney(total * 0.7) },
        ]
  if (quote.installments.length > 0) {
    assertInstallmentsComplete(installments)
  }

  // Order/project owner can differ from quote owner at accept time.
  const ownerId = await resolveOwnerId(
    formData?.get('ownerId'),
    quote.ownerId || quote.createdById || session.userId
  )
  const ownerUser = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { id: true, name: true },
  })

  const orderNumber = await nextOrderNumber()
  const projectCode = await nextProjectCode()

  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.order.create({
      data: {
        number: orderNumber,
        title: quote.title,
        status: 'ACTIVE',
        totalAmount: total,
        notes: quote.notes,
        quoteId: quote.id,
        customerId: quote.customerId,
        ownerId,
      },
    })

    const project = await tx.project.create({
      data: {
        code: projectCode,
        title: quote.title,
        status: 'ACTIVE',
        customerId: quote.customerId,
        orderId: order.id,
        ownerId,
        notes: `由報價 ${quote.number} 轉入`,
        members: {
          create: {
            userId: ownerId,
            roleLabel: 'owner',
          },
        },
      },
    })

    // Ensure acceptor is also a member if different from owner.
    if (session.userId !== ownerId) {
      await tx.projectMember.upsert({
        where: { projectId_userId: { projectId: project.id, userId: session.userId } },
        update: {},
        create: { projectId: project.id, userId: session.userId, roleLabel: 'member' },
      })
    }

    // Each instalment gets a due date so Payment Notice can classify overdue vs upcoming.
    // 1st: +7 calendar days; later: +7 + 30*i days (editable later on project).
    const acceptNow = Date.now()
    for (let i = 0; i < installments.length; i++) {
      const item = installments[i]
      if (item.amount <= 0) continue
      const offsetDays = 7 + i * 30
      await tx.receivable.create({
        data: {
          projectId: project.id,
          kind: receivableKindFromLabel(item.label, i, installments.length),
          label: `${item.label}（${item.percent}%）`,
          amount: roundMoney(item.amount),
          status: 'DUE',
          dueDate: new Date(acceptNow + offsetDays * 24 * 60 * 60 * 1000),
        },
      })
    }

    // Seed one schedule item from quote-level work date / location.
    let scheduleSeeded = 0
    if (quote.workDate) {
      await tx.scheduleItem.create({
        data: {
          projectId: project.id,
          kind: 'SET',
          title: quote.title.slice(0, 200),
          location: quote.location,
          startsAt: quote.workDate,
          endsAt: null,
          allDay: true,
          notes: [`由報價 ${quote.number} 帶入`, quote.notes?.trim() || null]
            .filter(Boolean)
            .join('\n')
            .slice(0, 1000),
          sortOrder: 1,
        },
      })
      scheduleSeeded = 1
    }

    await tx.quote.update({
      where: { id: quote.id },
      data: { status: 'ACCEPTED', acceptedAt: new Date() },
    })

    return { order, project, scheduleSeeded }
  })

  await writeAudit({
    entityType: 'Quote',
    entityId: quote.id,
    action: 'ACCEPT',
    summary: `接受報價 ${quote.number} → 訂單 ${result.order.number}／項目 ${result.project.code}（負責人 ${ownerUser?.name || ownerId}）`,
    projectId: result.project.id,
    actorId: session.userId,
    payload: {
      orderId: result.order.id,
      projectId: result.project.id,
      total,
      ownerId,
      quoteOwnerId: quote.ownerId,
    },
  })
  await writeAudit({
    entityType: 'Order',
    entityId: result.order.id,
    action: 'CREATE',
    summary: `建立訂單 ${result.order.number}`,
    projectId: result.project.id,
    actorId: session.userId,
  })
  await writeAudit({
    entityType: 'Project',
    entityId: result.project.id,
    action: 'CREATE',
    summary: `建立項目 ${result.project.code}`,
    projectId: result.project.id,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `quote:accept:${quote.id}`,
      headline: `【報價確認】${quote.number} → 已接受`,
      lines: [
        `訂單 ${result.order.number}／項目 ${result.project.code}`,
        `合計 ${total.toFixed(2)} · 負責人 ${ownerUser?.name || ownerId}`,
        result.scheduleSeeded
          ? `已由報價施工日期寫入 ${result.scheduleSeeded} 筆工作排程`
          : '',
      ].filter(Boolean),
      linkPath: `/projects/${result.project.id}`,
      actorName: session.name,
      projectId: result.project.id,
    })
  )

  revalidatePath('/quotes')
  revalidatePath('/projects')
  revalidatePath(`/quotes/${quoteId}`)
  redirect(`/projects/${result.project.id}`)
}
