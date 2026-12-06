'use server'

import prisma from '@/lib/prisma'
import { getSession } from './auth'
import {
  missingRequiredLedgerKinds,
  type RequiredLedgerAttachmentKind,
} from '@/lib/ledgerAttachment'

export type IncompleteLedgerRecord = {
  id: string
  date: string
  type: string
  amount: number
  content: string | null
  note: string | null
  status: string
  categoryPath: string
  poolName: string | null
  userName: string | null
  attachmentCount: number
  presentKinds: string[]
  missingKinds: RequiredLedgerAttachmentKind[]
}

/**
 * Approved public-ledger 帳目 missing any of the three required attachment kinds
 * (付款通知 / 支付憑證 / 正式收據). OTHER does not count toward completeness.
 */
export async function getIncompleteLedgerAttachmentRecords(limit = 150): Promise<{
  items: IncompleteLedgerRecord[]
  totalIncomplete: number
}> {
  const session = await getSession()
  if (!session?.isAdmin) return { items: [], totalIncomplete: 0 }

  const capped = Math.min(Math.max(limit, 1), 300)

  // Fetch recent APPROVED records with attachment kinds; filter in app for missing taxonomy.
  const records = await prisma.record.findMany({
    where: { status: 'APPROVED' },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: 800,
    select: {
      id: true,
      date: true,
      type: true,
      amount: true,
      content: true,
      note: true,
      status: true,
      category: { select: { name: true } },
      subCategory: { select: { name: true } },
      thirdCategory: { select: { name: true } },
      pool: { select: { name: true } },
      user: { select: { roleName: true } },
      attachments: { select: { ledgerKind: true } },
    },
  })

  const incomplete: IncompleteLedgerRecord[] = []
  for (const record of records) {
    const kinds = record.attachments.map((a) => a.ledgerKind)
    const missing = missingRequiredLedgerKinds(kinds)
    if (missing.length === 0) continue
    incomplete.push({
      id: record.id,
      date: record.date.toISOString(),
      type: record.type,
      amount: record.amount,
      content: record.content,
      note: record.note,
      status: record.status,
      categoryPath:
        [record.category?.name, record.subCategory?.name, record.thirdCategory?.name]
          .filter(Boolean)
          .join(' / ') || '-',
      poolName: record.pool?.name ?? null,
      userName: record.user?.roleName ?? null,
      attachmentCount: record.attachments.length,
      presentKinds: [...new Set(kinds.filter((k) => k !== 'OTHER'))],
      missingKinds: missing,
    })
  }

  // Prefer rows that already have files (relabel / top-up) before empty ones.
  incomplete.sort((a, b) => {
    if (a.attachmentCount > 0 && b.attachmentCount === 0) return -1
    if (a.attachmentCount === 0 && b.attachmentCount > 0) return 1
    return new Date(b.date).getTime() - new Date(a.date).getTime()
  })

  return {
    items: incomplete.slice(0, capped),
    totalIncomplete: incomplete.length,
  }
}

/** Full record payload for backfill modal (admin). */
export async function getLedgerRecordDetail(recordId: string) {
  const session = await getSession()
  if (!session?.isAdmin) return null

  return prisma.record.findUnique({
    where: { id: recordId },
    include: {
      category: { select: { name: true } },
      subCategory: { select: { name: true } },
      thirdCategory: { select: { name: true } },
      pool: { select: { name: true } },
      user: { select: { roleName: true } },
      attachments: {
        orderBy: { createdAt: 'desc' },
        include: { uploader: { select: { roleName: true } } },
      },
      memos: {
        orderBy: { createdAt: 'desc' },
        include: { author: { select: { roleName: true } } },
      },
    },
  })
}
