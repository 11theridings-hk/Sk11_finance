'use server'

import { revalidatePath } from 'next/cache'
import type { ProjectStatus } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/auth'
import { can, canCreateScheduleItem, requireCapability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import { resolveOwnerId } from '@/lib/staff'
import { parseHkDatetimeLocal, scheduleKindLabel, SCHEDULE_KINDS } from '@/lib/schedule'
import { PROJECT_STATUS_LABELS } from '@/lib/project-status'
import { addProjectUpdateForActor } from '@/lib/project-updates'
import { normalizeGroupJid } from '@/lib/whatsapp/group-jid'
import { upsertGroupTarget } from '@/lib/whatsapp/ops-routing'
import { trySyncRoutingToGateway } from '@/lib/whatsapp/targets'
import {
  enqueueNotify,
  notifyFinanceStaff,
  notifyProjectOpsGroup,
} from '@/lib/reminders/event-notify'
import { requireModule } from '@/lib/modules'

const PROJECT_STATUSES: ProjectStatus[] = ['ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']

function parseProjectStatus(raw: FormDataEntryValue | null): ProjectStatus {
  const value = String(raw || '').trim() as ProjectStatus
  if (!PROJECT_STATUSES.includes(value)) throw new Error('無效項目狀態')
  return value
}

function readScheduleForm(formData: FormData) {
  const kindRaw = String(formData.get('kind') || 'OTHER').trim().toUpperCase()
  const kind = SCHEDULE_KINDS.some((k) => k.value === kindRaw) ? kindRaw : 'OTHER'
  const title = String(formData.get('title') || '').trim()
  const location = String(formData.get('location') || '').trim() || null
  const notes = String(formData.get('notes') || '').trim() || null
  const startsAt = parseHkDatetimeLocal(String(formData.get('startsAt') || ''))
  const endsRaw = String(formData.get('endsAt') || '').trim()
  const endsAt = endsRaw ? parseHkDatetimeLocal(endsRaw) : null
  if (endsAt && endsAt.getTime() < startsAt.getTime()) {
    throw new Error('結束時間不可早於開始時間')
  }
  if (!title) throw new Error('請填寫工作名稱／內容標題')
  return { kind, title, location, notes, startsAt, endsAt }
}

export async function addProjectUpdate(projectId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  await addProjectUpdateForActor(session, {
    projectId,
    body: String(formData.get('body') || ''),
  })

  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/projects')
}

/** Bind / clear project WhatsApp group for ops reminders. */
export async function updateProjectWhatsAppGroup(projectId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  if (!can(session, 'manageQuotes') && !can(session, 'viewFinance') && !can(session, 'manageWhatsApp')) {
    throw new Error('權限不足')
  }

  const project = await prisma.project.findUnique({ where: { id: projectId } })
  if (!project) throw new Error('項目不存在')

  const previous = project.whatsappGroupJid
  const raw = String(formData.get('whatsappGroupJid') || '').trim()
  const jid = raw ? normalizeGroupJid(raw) : null

  await prisma.project.update({
    where: { id: projectId },
    data: { whatsappGroupJid: jid },
  })

  await upsertGroupTarget({
    jid,
    previousJid: previous,
    label: `項目 ${project.code}`,
  })
  await trySyncRoutingToGateway()

  await writeAudit({
    entityType: 'Project',
    entityId: projectId,
    projectId,
    action: 'UPDATE',
    summary: jid ? `設定 WhatsApp 群組 ${jid}` : '清除項目 WhatsApp 群組',
    actorId: session.userId,
  })

  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/settings/whatsapp')
}

/** Change project-stage owner; optionally mirror to linked order. */
export async function updateProjectOwner(projectId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  // Ops leads can reassign; UPDATER cannot.
  if (!can(session, 'manageQuotes') && !can(session, 'viewFinance')) {
    throw new Error('權限不足')
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { order: true, owner: { select: { name: true } } },
  })
  if (!project) throw new Error('項目不存在')

  const ownerId = await resolveOwnerId(formData.get('ownerId'), project.ownerId || session.userId)
  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { id: true, name: true },
  })
  if (!owner) throw new Error('負責人無效')

  await prisma.$transaction(async (tx) => {
    await tx.project.update({ where: { id: projectId }, data: { ownerId } })
    if (project.orderId) {
      await tx.order.update({ where: { id: project.orderId }, data: { ownerId } })
    }
    await tx.projectMember.upsert({
      where: { projectId_userId: { projectId, userId: ownerId } },
      update: { roleLabel: 'owner' },
      create: { projectId, userId: ownerId, roleLabel: 'owner' },
    })
  })

  await writeAudit({
    entityType: 'Project',
    entityId: projectId,
    projectId,
    action: 'OWNER',
    summary: `項目負責人 → ${owner.name}`,
    actorId: session.userId,
    payload: { ownerId, previousOwnerId: project.ownerId },
  })

  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/projects')
}

/**
 * Soft archive / lifecycle — never hard-delete projects.
 * ADMIN／FINANCE only. COMPLETED／CANCELLED leave the default「進行中」列表.
 */
export async function updateProjectStatus(projectId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  if (!can(session, 'viewFinance') && !can(session, 'manageUsers')) {
    throw new Error('權限不足（需財務員／管理員變更項目狀態）')
  }

  const status = parseProjectStatus(formData.get('status'))
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { order: { select: { id: true, status: true } } },
  })
  if (!project) throw new Error('項目不存在')
  if (project.status === status) return

  await prisma.$transaction(async (tx) => {
    await tx.project.update({
      where: { id: projectId },
      data: {
        status,
        ...(status === 'COMPLETED' && !project.endDate ? { endDate: new Date() } : {}),
      },
    })
    if (project.orderId) {
      const orderStatus =
        status === 'COMPLETED' ? 'COMPLETED' : status === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE'
      await tx.order.update({
        where: { id: project.orderId },
        data: { status: orderStatus },
      })
    }
  })

  await writeAudit({
    entityType: 'Project',
    entityId: projectId,
    projectId,
    action: 'STATUS',
    summary: `項目狀態 ${PROJECT_STATUS_LABELS[project.status]} → ${PROJECT_STATUS_LABELS[status]}`,
    actorId: session.userId,
    payload: { from: project.status, to: status },
  })

  enqueueNotify(() =>
    notifyFinanceStaff({
      eventKey: `project:status:${projectId}:${status}`,
      headline: `【項目狀態】${project.code} ${project.title}`,
      lines: [
        `${PROJECT_STATUS_LABELS[project.status]} → ${PROJECT_STATUS_LABELS[status]}`,
        status === 'COMPLETED' || status === 'CANCELLED' ? '（封存／離開進行中列表）' : '',
      ].filter(Boolean),
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
      projectId,
    })
  )

  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/projects')
}

export async function addProjectScheduleItem(projectId: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'updateProjectLog')

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  if (
    !canCreateScheduleItem(session, {
      updaterCanCreateScheduleItems: company?.updaterCanCreateScheduleItems ?? true,
    })
  ) {
    throw new Error('此角色未開放「新增工作行」（可於用戶設定開關）')
  }

  const project = await prisma.project.findUnique({ where: { id: projectId } })
  if (!project) throw new Error('項目不存在')

  const data = readScheduleForm(formData)
  const maxSort = await prisma.scheduleItem.aggregate({
    where: { projectId },
    _max: { sortOrder: true },
  })

  const item = await prisma.scheduleItem.create({
    data: {
      projectId,
      kind: data.kind,
      title: data.title,
      location: data.location,
      notes: data.notes,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
    },
  })

  await writeAudit({
    entityType: 'ScheduleItem',
    entityId: item.id,
    projectId,
    action: 'CREATE',
    summary: `新增工作：${scheduleKindLabel(data.kind)} · ${data.title}`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyProjectOpsGroup({
      projectId,
      eventKey: `schedule:create:${item.id}`,
      headline: `【排程新增】${project.code} ${project.title}`,
      lines: [`${scheduleKindLabel(data.kind)} · ${data.title}`],
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
    })
  )

  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/schedule')
}

export async function updateProjectScheduleItem(
  projectId: string,
  itemId: string,
  formData: FormData
) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'updateProjectLog')

  const existing = await prisma.scheduleItem.findFirst({
    where: { id: itemId, projectId },
  })
  if (!existing) throw new Error('工作項目不存在')

  const data = readScheduleForm(formData)
  await prisma.scheduleItem.update({
    where: { id: itemId },
    data: {
      kind: data.kind,
      title: data.title,
      location: data.location,
      notes: data.notes,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
    },
  })

  await writeAudit({
    entityType: 'ScheduleItem',
    entityId: itemId,
    projectId,
    action: 'UPDATE',
    summary: `更新工作：${scheduleKindLabel(data.kind)} · ${data.title}`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyProjectOpsGroup({
      projectId,
      eventKey: `schedule:update:${itemId}:${Date.now()}`,
      headline: `【排程變更】`,
      lines: [`更新：${scheduleKindLabel(data.kind)} · ${data.title}`],
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
    })
  )

  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/schedule')
}

export async function toggleProjectScheduleComplete(projectId: string, itemId: string) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'updateProjectLog')

  const existing = await prisma.scheduleItem.findFirst({
    where: { id: itemId, projectId },
  })
  if (!existing) throw new Error('工作項目不存在')

  const completedAt = existing.completedAt ? null : new Date()
  await prisma.scheduleItem.update({
    where: { id: itemId },
    data: { completedAt },
  })

  await writeAudit({
    entityType: 'ScheduleItem',
    entityId: itemId,
    projectId,
    action: completedAt ? 'COMPLETE' : 'REOPEN',
    summary: `${completedAt ? '完成' : '重開'}工作：${existing.title}`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyProjectOpsGroup({
      projectId,
      eventKey: `schedule:${completedAt ? 'complete' : 'reopen'}:${itemId}:${Date.now()}`,
      headline: `【排程變更】`,
      lines: [`${completedAt ? '完成' : '重開'}：${existing.title}`],
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
    })
  )

  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/schedule')
}

export async function deleteProjectScheduleItem(projectId: string, itemId: string) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'updateProjectLog')

  const existing = await prisma.scheduleItem.findFirst({
    where: { id: itemId, projectId },
  })
  if (!existing) throw new Error('工作項目不存在')
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { code: true, title: true },
  })

  await prisma.scheduleItem.delete({ where: { id: itemId } })

  await writeAudit({
    entityType: 'ScheduleItem',
    entityId: itemId,
    projectId,
    action: 'DELETE',
    summary: `刪除工作：${existing.title}`,
    actorId: session.userId,
  })

  enqueueNotify(async () => {
    const label = project ? `${project.code} ${project.title}` : projectId
    await notifyProjectOpsGroup({
      projectId,
      eventKey: `schedule:delete:${itemId}`,
      headline: `【排程刪除】${label}`,
      lines: [`已刪除工作：${existing.title}`],
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
    })
    await notifyFinanceStaff({
      eventKey: `schedule:delete:${itemId}:fin`,
      headline: `【工作刪除】${label}`,
      lines: [`項目工作已刪除：${existing.title}`],
      linkPath: `/projects/${projectId}`,
      actorName: session.name,
      projectId,
    })
  })

  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/schedule')
}

const MAX_SCHEDULE_ATTACHMENTS = 20
const MAX_ATTACHMENT_BYTES = 3.5 * 1024 * 1024

function collectUploadBlobs(formData: FormData) {
  const entries = formData.getAll('files')
  const blobs: Array<{ blob: Blob; name: string }> = []
  for (const entry of entries) {
    if (typeof entry === 'string') continue
    // Next/undici may yield File or Blob; avoid brittle instanceof File
    const anyEntry = entry as Blob & { name?: string; size: number }
    if (!anyEntry || typeof anyEntry.arrayBuffer !== 'function') continue
    if (!anyEntry.size || anyEntry.size <= 0) continue
    blobs.push({
      blob: anyEntry,
      name: typeof anyEntry.name === 'string' && anyEntry.name ? anyEntry.name : 'upload.bin',
    })
  }
  return blobs
}

export async function uploadScheduleItemAttachments(
  projectId: string,
  itemId: string,
  formData: FormData
) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'updateProjectLog')

  const item = await prisma.scheduleItem.findFirst({
    where: { id: itemId, projectId },
    include: { _count: { select: { attachments: true } } },
  })
  if (!item) throw new Error('工作項目不存在')

  const { bufferToWebp, imageDataUrl } = await import('@/lib/media/server-webp')
  const files = collectUploadBlobs(formData)
  const sourceNames = formData.getAll('sourceNames').map((v) => String(v || ''))
  if (files.length === 0) {
    throw new Error('請選擇檔案（未收到上傳內容，請再試一次）')
  }

  if (item._count.attachments + files.length > MAX_SCHEDULE_ATTACHMENTS) {
    throw new Error(`每項工作最多 ${MAX_SCHEDULE_ATTACHMENTS} 張附件`)
  }

  let saved = 0
  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      const raw = Buffer.from(await file.blob.arrayBuffer())
      if (raw.length > 12 * 1024 * 1024) {
        throw new Error(`檔案過大：${file.name}`)
      }
      let converted
      try {
        converted = await bufferToWebp(raw)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        throw new Error(`無法處理圖片（${sourceNames[i] || file.name}）：${msg}`)
      }
      if (converted.size > MAX_ATTACHMENT_BYTES) {
        throw new Error(`壓縮後仍過大：${file.name}`)
      }
      const sourceName = sourceNames[i] || file.name
      const baseName = (sourceName.replace(/\.[^.]+$/, '') || 'drawing').slice(0, 80)
      const ext =
        converted.mimeType === 'image/png'
          ? 'png'
          : converted.mimeType === 'image/jpeg'
            ? 'jpg'
            : 'webp'
      await prisma.attachment.create({
        data: {
          projectId,
          scheduleItemId: itemId,
          fileUrl: imageDataUrl(converted.buffer, converted.mimeType),
          fileName: `${baseName}.${ext}`,
          mimeType: converted.mimeType,
          size: converted.size,
          sourceName: sourceName.slice(0, 200),
          note:
            converted.width && converted.height
              ? `${converted.mimeType} ${converted.width}×${converted.height}`
              : converted.mimeType,
        },
      })
      saved += 1
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/scheduleItemId|Unknown argument|column .* does not exist/i.test(msg)) {
      throw new Error('資料庫尚未更新（請部署 migration：schedule_item_attachments）')
    }
    throw err instanceof Error ? err : new Error(msg)
  }

  await writeAudit({
    entityType: 'ScheduleItem',
    entityId: itemId,
    projectId,
    action: 'ATTACH',
    summary: `工作附件＋${saved}（WebP）：${item.title}`,
    actorId: session.userId,
  })

  revalidatePath(`/projects/${projectId}`)
  revalidatePath(`/schedule/items/${itemId}/print`)
  revalidatePath('/schedule')
}

export async function deleteScheduleItemAttachment(
  projectId: string,
  itemId: string,
  attachmentId: string
) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  requireCapability(session, 'updateProjectLog')

  const existing = await prisma.attachment.findFirst({
    where: { id: attachmentId, scheduleItemId: itemId, projectId },
  })
  if (!existing) throw new Error('附件不存在')

  await prisma.attachment.delete({ where: { id: attachmentId } })

  await writeAudit({
    entityType: 'Attachment',
    entityId: attachmentId,
    projectId,
    action: 'DELETE',
    summary: `刪除工作附件：${existing.fileName || attachmentId}`,
    actorId: session.userId,
  })

  revalidatePath(`/projects/${projectId}`)
  revalidatePath(`/schedule/items/${itemId}/print`)
  revalidatePath('/schedule')
}
