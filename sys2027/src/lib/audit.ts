import { prisma } from './prisma'

type WriteAuditInput = {
  entityType: string
  entityId: string
  action: string
  summary: string
  projectId?: string | null
  actorId?: string | null
  payload?: unknown
}

export async function writeAudit(input: WriteAuditInput) {
  return prisma.auditEvent.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      summary: input.summary,
      projectId: input.projectId ?? null,
      actorId: input.actorId ?? null,
      payload: input.payload === undefined ? undefined : (input.payload as object),
    },
  })
}
