'use server'

import { revalidatePath } from 'next/cache'
import { UserRole } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { hashPassword, requireSession } from '@/lib/auth'
import { requireCapability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import { normalizePhoneDigits } from '@/lib/phone'
import {
  removeUserWhatsAppTargets,
  syncUserWhatsAppTarget,
  trySyncRoutingToGateway,
} from '@/lib/whatsapp/targets'
import {
  enqueueNotify,
  notifyAdmins,
  roleLabel,
} from '@/lib/reminders/event-notify'

const ROLES: UserRole[] = ['ADMIN', 'FINANCE', 'QUOTER', 'UPDATER']

function parseRole(raw: FormDataEntryValue | null): UserRole {
  const value = String(raw || '')
  if (!ROLES.includes(value as UserRole)) throw new Error('無效角色')
  return value as UserRole
}

function wantsWaWhitelist(formData: FormData) {
  const raw = formData.get('waWhitelist')
  return raw === 'on' || raw === '1' || raw === 'true'
}

async function afterWaChange() {
  revalidatePath('/settings/users')
  revalidatePath('/settings/whatsapp')
  await trySyncRoutingToGateway()
}

/** 角色功能開關（目前：成員可否新增工作行） */
export async function saveRoleFeatureFlags(formData: FormData) {
  const session = await requireSession()
  requireCapability(session, 'manageUsers')

  const updaterCanCreateScheduleItems =
    formData.get('updaterCanCreateScheduleItems') === 'on' ||
    formData.get('updaterCanCreateScheduleItems') === '1' ||
    formData.get('updaterCanCreateScheduleItems') === 'true'

  await prisma.companyProfile.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      companyName: '',
      updaterCanCreateScheduleItems,
    },
    update: { updaterCanCreateScheduleItems },
  })

  await writeAudit({
    entityType: 'CompanyProfile',
    entityId: 'default',
    action: 'UPDATE',
    summary: `角色功能：成員新增工作行 → ${updaterCanCreateScheduleItems ? '開' : '關'}`,
    actorId: session.userId,
    payload: { updaterCanCreateScheduleItems },
  })

  enqueueNotify(() =>
    notifyAdmins({
      eventKey: `role-flags:schedule:${updaterCanCreateScheduleItems ? 'on' : 'off'}:${Date.now()}`,
      headline: '【限權變動】成員新增工作行',
      lines: [`已${updaterCanCreateScheduleItems ? '開啟' : '關閉'}`],
      linkPath: '/settings/users',
      actorName: session.name,
    })
  )

  revalidatePath('/settings/users')
  revalidatePath('/projects')
}

export async function createUser(formData: FormData) {
  const session = await requireSession()
  requireCapability(session, 'manageUsers')

  const email = String(formData.get('email') || '')
    .trim()
    .toLowerCase()
  const name = String(formData.get('name') || '').trim()
  const password = String(formData.get('password') || '')
  const role = parseRole(formData.get('role'))
  const phoneDigits = normalizePhoneDigits(String(formData.get('phoneDigits') || ''))
  const waWhitelist = wantsWaWhitelist(formData)

  if (!email || !name) throw new Error('請填寫姓名與電郵')
  if (password.length < 8) throw new Error('密碼最少 8 位')
  if (String(formData.get('phoneDigits') || '').trim() && !phoneDigits) {
    throw new Error('電話格式不正確（請用 852xxxxxxxx 或 8 位本地號碼）')
  }

  const canCreateLedgerEntries =
    formData.get('canCreateLedgerEntries') === 'on' ||
    formData.get('canCreateLedgerEntries') === '1' ||
    formData.get('canCreateLedgerEntries') === 'true'

  const passwordHash = await hashPassword(password)
  const user = await prisma.user.create({
    data: { email, name, role, passwordHash, phoneDigits, canCreateLedgerEntries },
  })

  await syncUserWhatsAppTarget({
    userId: user.id,
    name: user.name,
    phoneDigits: waWhitelist ? phoneDigits : null,
  })

  await writeAudit({
    entityType: 'User',
    entityId: user.id,
    action: 'CREATE',
    summary: `建立用戶 ${user.email}（${role}）${phoneDigits ? `／電話 ${phoneDigits}` : ''}${
      waWhitelist && phoneDigits ? '／已加入 WhatsApp 白名單' : ''
    }`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyAdmins({
      eventKey: `user:create:${user.id}`,
      headline: `【用戶新增】${user.name}`,
      lines: [
        `${user.email} · ${roleLabel(role)}`,
        canCreateLedgerEntries ? '可入帳' : '不可入帳',
        waWhitelist && phoneDigits ? '已加入 WhatsApp 白名單' : '',
      ].filter(Boolean),
      linkPath: '/settings/users',
      actorName: session.name,
    })
  )

  await afterWaChange()
}

export async function updateUserProfile(userId: string, formData: FormData) {
  const session = await requireSession()
  requireCapability(session, 'manageUsers')

  const name = String(formData.get('name') || '').trim()
  const phoneDigits = normalizePhoneDigits(String(formData.get('phoneDigits') || ''))
  const waWhitelist = wantsWaWhitelist(formData)
  const role = parseRole(formData.get('role'))

  if (!name) throw new Error('請填寫姓名')
  if (String(formData.get('phoneDigits') || '').trim() && !phoneDigits) {
    throw new Error('電話格式不正確（請用 852xxxxxxxx 或 8 位本地號碼）')
  }
  if (userId === session.userId && role !== 'ADMIN') {
    throw new Error('不可移除自己的管理員身分')
  }

  const canCreateLedgerEntries =
    formData.get('canCreateLedgerEntries') === 'on' ||
    formData.get('canCreateLedgerEntries') === '1' ||
    formData.get('canCreateLedgerEntries') === 'true'

  const before = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, role: true, canCreateLedgerEntries: true },
  })
  if (!before) throw new Error('用戶不存在')

  const user = await prisma.user.update({
    where: { id: userId },
    data: { name, phoneDigits, role, canCreateLedgerEntries },
  })

  await syncUserWhatsAppTarget({
    userId: user.id,
    name: user.name,
    phoneDigits: waWhitelist ? phoneDigits : null,
  })

  await writeAudit({
    entityType: 'User',
    entityId: user.id,
    action: 'UPDATE',
    summary: `更新用戶 ${user.email}（${role}${phoneDigits ? `／${phoneDigits}` : ''}）${
      waWhitelist && phoneDigits ? '／白名單' : phoneDigits ? '／不加入白名單' : ''
    }${canCreateLedgerEntries ? '／可入帳' : '／不可入帳'}`,
    actorId: session.userId,
  })

  const changeLines = [
    before.role !== role
      ? `角色 ${roleLabel(before.role)} → ${roleLabel(role)}`
      : `角色 ${roleLabel(role)}`,
    before.canCreateLedgerEntries !== canCreateLedgerEntries
      ? `入帳權限 → ${canCreateLedgerEntries ? '開' : '關'}`
      : '',
    before.name !== name ? `姓名 → ${name}` : '',
    waWhitelist && phoneDigits ? 'WhatsApp 白名單：開' : phoneDigits ? 'WhatsApp 白名單：關' : '',
  ].filter(Boolean)

  enqueueNotify(() =>
    notifyAdmins({
      eventKey: `user:update:${user.id}:${Date.now()}`,
      headline: `【用戶變動】${user.name}`,
      lines: [user.email, ...changeLines],
      linkPath: '/settings/users',
      actorName: session.name,
    })
  )

  await afterWaChange()
}

export async function updateUserRole(userId: string, formData: FormData) {
  const session = await requireSession()
  requireCapability(session, 'manageUsers')
  const role = parseRole(formData.get('role'))

  if (userId === session.userId && role !== 'ADMIN') {
    throw new Error('不可移除自己的管理員身分')
  }

  const before = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, role: true },
  })
  if (!before) throw new Error('用戶不存在')

  const user = await prisma.user.update({
    where: { id: userId },
    data: { role },
  })

  await writeAudit({
    entityType: 'User',
    entityId: user.id,
    action: 'ROLE',
    summary: `用戶 ${user.email} 角色 → ${role}`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyAdmins({
      eventKey: `user:role:${user.id}:${role}`,
      headline: `【角色變動】${user.name}`,
      lines: [
        user.email,
        `${roleLabel(before.role)} → ${roleLabel(role)}`,
      ],
      linkPath: '/settings/users',
      actorName: session.name,
    })
  )

  revalidatePath('/settings/users')
}

export async function resetUserPassword(userId: string, formData: FormData) {
  const session = await requireSession()
  requireCapability(session, 'manageUsers')
  const password = String(formData.get('password') || '')
  if (password.length < 8) throw new Error('密碼最少 8 位')

  const passwordHash = await hashPassword(password)
  const user = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  })

  await writeAudit({
    entityType: 'User',
    entityId: user.id,
    action: 'PASSWORD',
    summary: `重設用戶密碼 ${user.email}`,
    actorId: session.userId,
  })

  revalidatePath('/settings/users')
}

export async function deleteUser(userId: string) {
  const session = await requireSession()
  requireCapability(session, 'manageUsers')

  if (userId === session.userId) {
    throw new Error('不可刪除目前登入的帳號')
  }

  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new Error('用戶不存在')

  if (user.role === 'ADMIN') {
    const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } })
    if (adminCount <= 1) throw new Error('不可刪除唯一的管理員')
  }

  // Reassign required FKs to the acting admin, clear optional owner links, then delete.
  await prisma.$transaction(async (tx) => {
    await tx.whatsAppTarget.deleteMany({ where: { userId } })
    await tx.projectMember.deleteMany({ where: { userId } })

    await tx.quote.updateMany({ where: { ownerId: userId }, data: { ownerId: null } })
    await tx.order.updateMany({ where: { ownerId: userId }, data: { ownerId: null } })
    await tx.project.updateMany({ where: { ownerId: userId }, data: { ownerId: null } })

    await tx.quote.updateMany({
      where: { createdById: userId },
      data: { createdById: session.userId },
    })
    await tx.projectUpdate.updateMany({
      where: { authorId: userId },
      data: { authorId: session.userId },
    })
    await tx.changeOrder.updateMany({
      where: { createdById: userId },
      data: { createdById: session.userId },
    })

    await tx.auditEvent.updateMany({ where: { actorId: userId }, data: { actorId: null } })
    await tx.ledgerEntry.updateMany({ where: { createdById: userId }, data: { createdById: null } })
    await tx.payment.updateMany({ where: { recordedById: userId }, data: { recordedById: null } })

    await tx.user.delete({ where: { id: userId } })
  })

  await writeAudit({
    entityType: 'User',
    entityId: userId,
    action: 'DELETE',
    summary: `刪除用戶 ${user.email}（其報價／日誌紀錄已轉交目前管理員）`,
    actorId: session.userId,
  })

  enqueueNotify(() =>
    notifyAdmins({
      eventKey: `user:delete:${userId}`,
      headline: `【用戶刪除】${user.name}`,
      lines: [`${user.email} · ${roleLabel(user.role)}`],
      linkPath: '/settings/users',
      actorName: session.name,
    })
  )

  await removeUserWhatsAppTargets(userId).catch(() => undefined)
  await afterWaChange()
}
