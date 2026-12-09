import { prisma } from '@/lib/prisma'
import { requireCapability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import type { SessionUser } from '@/lib/auth'
import { enqueueNotify, notifyProjectOpsGroup } from '@/lib/reminders/event-notify'

export type ProjectUpdateInput = {
  projectId: string
  body: string
}

/** Shared project log write used by web form + WhatsApp skill. */
export async function addProjectUpdateForActor(actor: SessionUser, input: ProjectUpdateInput) {
  requireCapability(actor, 'updateProjectLog')

  const body = String(input.body || '').trim()
  if (!body) throw new Error('請輸入日誌內容')

  const project = await prisma.project.findUnique({ where: { id: input.projectId } })
  if (!project) throw new Error('項目不存在')

  const update = await prisma.projectUpdate.create({
    data: {
      projectId: input.projectId,
      authorId: actor.userId,
      body,
    },
  })

  await writeAudit({
    entityType: 'ProjectUpdate',
    entityId: update.id,
    projectId: input.projectId,
    action: 'CREATE',
    summary: `項目日誌：${body.slice(0, 80)}`,
    actorId: actor.userId,
  })

  enqueueNotify(() =>
    notifyProjectOpsGroup({
      projectId: input.projectId,
      eventKey: `log:${update.id}`,
      headline: `【日誌更新】${project.code} ${project.title}`,
      lines: [body.slice(0, 200)],
      linkPath: `/projects/${input.projectId}`,
      actorName: actor.name,
    })
  )

  return { update, project }
}
