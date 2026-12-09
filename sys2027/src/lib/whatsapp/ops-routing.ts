import { prisma } from '@/lib/prisma'
import { normalizeGroupJid } from '@/lib/whatsapp/group-jid'

export type OpsRoute =
  | { kind: 'project_group'; address: string; projectCode: string; projectTitle: string }
  | { kind: 'default_group'; address: string; projectCode: string; projectTitle: string }
  | { kind: 'none'; projectCode: string; projectTitle: string; reason: string }

/**
 * Project ops alerts → project WhatsApp group, else company default group.
 * Always include project code/title in message text when using default group.
 */
export async function resolveProjectOpsRoute(projectId: string): Promise<OpsRoute> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, code: true, title: true, whatsappGroupJid: true },
  })
  if (!project) {
    return { kind: 'none', projectCode: '?', projectTitle: '?', reason: 'project_missing' }
  }

  const projectJid = project.whatsappGroupJid?.trim() || null
  if (projectJid) {
    return {
      kind: 'project_group',
      address: projectJid,
      projectCode: project.code,
      projectTitle: project.title,
    }
  }

  const company = await prisma.companyProfile.findUnique({
    where: { id: 'default' },
    select: { whatsappDefaultGroupJid: true },
  })
  const defaultJid = company?.whatsappDefaultGroupJid?.trim() || null
  if (defaultJid) {
    return {
      kind: 'default_group',
      address: defaultJid,
      projectCode: project.code,
      projectTitle: project.title,
    }
  }

  return {
    kind: 'none',
    projectCode: project.code,
    projectTitle: project.title,
    reason: 'no_group_configured',
  }
}

/** Upsert a GROUP whitelist row so Gateway routing can include it. */
export async function upsertGroupTarget(opts: {
  jid: string | null
  label: string
  previousJid?: string | null
}) {
  const previous = opts.previousJid?.trim() || null
  if (previous && previous !== (opts.jid || null)) {
    await prisma.whatsAppTarget.deleteMany({
      where: { kind: 'GROUP', address: previous },
    })
  }
  if (!opts.jid) return null
  const jid = normalizeGroupJid(opts.jid)
  if (!jid) return null
  return prisma.whatsAppTarget.upsert({
    where: { kind_address: { kind: 'GROUP', address: jid } },
    update: { label: opts.label, enabled: true },
    create: { kind: 'GROUP', address: jid, label: opts.label, enabled: true },
  })
}
