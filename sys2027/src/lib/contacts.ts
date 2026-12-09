import { prisma } from '@/lib/prisma'
import { requireCapability, type Capability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import type { SessionUser } from '@/lib/auth'

export type ContactInput = {
  name: string
  companyName?: string | null
  title?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  taxId?: string | null
  note?: string | null
}

export const CONTACT_CAPABILITY: Capability = 'manageContacts'

export function normalizeContactInput(raw: Partial<ContactInput>): ContactInput {
  const name = String(raw.name || '').trim()
  return {
    name,
    companyName: String(raw.companyName || '').trim() || null,
    title: String(raw.title || '').trim() || null,
    phone: String(raw.phone || '').trim() || null,
    email: String(raw.email || '').trim() || null,
    address: String(raw.address || '').trim() || null,
    taxId: String(raw.taxId || '').trim() || null,
    note: String(raw.note || '').trim() || null,
  }
}

/** Shared create used by web form + WhatsApp skill. Enforces role capability. */
export async function createContactRecord(actor: SessionUser, raw: Partial<ContactInput>) {
  requireCapability(actor, CONTACT_CAPABILITY)
  const data = normalizeContactInput(raw)
  if (!data.name) throw new Error('請填寫聯絡人姓名')

  const contact = await prisma.customer.create({ data })
  await writeAudit({
    entityType: 'Customer',
    entityId: contact.id,
    action: 'CREATE',
    summary: `新增聯絡人 ${contact.name}`,
    actorId: actor.userId,
  })
  return contact
}

export async function updateContactRecord(
  actor: SessionUser,
  id: string,
  raw: Partial<ContactInput>
) {
  requireCapability(actor, CONTACT_CAPABILITY)
  const data = normalizeContactInput(raw)
  if (!data.name) throw new Error('請填寫聯絡人姓名')

  const contact = await prisma.customer.update({ where: { id }, data })
  await writeAudit({
    entityType: 'Customer',
    entityId: contact.id,
    action: 'UPDATE',
    summary: `更新聯絡人 ${contact.name}`,
    actorId: actor.userId,
  })
  return contact
}

export async function deleteContactRecord(actor: SessionUser, id: string) {
  requireCapability(actor, CONTACT_CAPABILITY)
  const contact = await prisma.customer.findUnique({ where: { id } })
  if (!contact) throw new Error('聯絡人不存在')

  const usage = await prisma.quote.count({ where: { customerId: id } })
  if (usage > 0) throw new Error('此聯絡人已用於報價，無法刪除')

  await prisma.customer.delete({ where: { id } })
  await writeAudit({
    entityType: 'Customer',
    entityId: id,
    action: 'DELETE',
    summary: `刪除聯絡人 ${contact.name}`,
    actorId: actor.userId,
  })
  return contact
}
