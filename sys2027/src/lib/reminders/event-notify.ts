import { ROLE_LABELS } from '@/lib/roles'
import { resolveProjectOpsRoute } from '@/lib/whatsapp/ops-routing'
import { appPath } from '@/lib/app-url'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import {
  dispatchWhatsAppReminder,
  listWhatsAppTargetsByRoles,
} from './dispatch-whatsapp'

type NotifyBody = {
  /** Stable-ish key fragment for ReminderDispatchLog idempotency */
  eventKey: string
  headline: string
  lines?: string[]
  linkPath?: string
  actorName?: string | null
  projectId?: string | null
}

function buildText(opts: NotifyBody) {
  const lines = [
    opts.headline,
    opts.actorName ? `操作人：${opts.actorName}` : null,
    ...(opts.lines || []),
    opts.linkPath ? `連結：${appPath(opts.linkPath)}` : null,
  ].filter((x): x is string => Boolean(x))
  return truncateWhatsAppText(lines.join('\n'))
}

/** Never throw to callers — WhatsApp notify must not break business writes. */
async function safeRun(label: string, fn: () => Promise<void>) {
  try {
    await fn()
  } catch (err) {
    console.error(`[wa-event] ${label}`, err instanceof Error ? err.message : err)
  }
}

/** 項目營運群（項目群 → 大眾群）：排程／日誌。 */
export async function notifyProjectOpsGroup(opts: NotifyBody & { projectId: string }) {
  await safeRun(`ops:${opts.eventKey}`, async () => {
    const route = await resolveProjectOpsRoute(opts.projectId)
    if (route.kind === 'none') return
    const headline =
      route.kind === 'default_group'
        ? `${opts.headline}\n（${route.projectCode} ${route.projectTitle}）`
        : opts.headline
    await dispatchWhatsAppReminder({
      idempotencyKey: `event:ops:${opts.eventKey}:${route.address}`,
      eventType: 'CUSTOM',
      targetAddress: route.address,
      text: buildText({ ...opts, headline }),
      projectId: opts.projectId,
    })
  })
}

/** 財務員以上（ADMIN／FINANCE）：報價／後加／封存／收支等變動。 */
export async function notifyFinanceStaff(opts: NotifyBody) {
  await safeRun(`finance:${opts.eventKey}`, async () => {
    const targets = await listWhatsAppTargetsByRoles(['ADMIN', 'FINANCE'])
    if (!targets.length) return
    const text = buildText(opts)
    await Promise.all(
      targets.map((t) =>
        dispatchWhatsAppReminder({
          idempotencyKey: `event:finance:${opts.eventKey}:${t.address}`,
          eventType: 'CUSTOM',
          targetAddress: t.address,
          text,
          projectId: opts.projectId ?? null,
        })
      )
    )
  })
}

/** 僅管理員：用戶／限權變動。 */
export async function notifyAdmins(opts: NotifyBody) {
  await safeRun(`admin:${opts.eventKey}`, async () => {
    const targets = await listWhatsAppTargetsByRoles(['ADMIN'])
    if (!targets.length) return
    const text = buildText(opts)
    await Promise.all(
      targets.map((t) =>
        dispatchWhatsAppReminder({
          idempotencyKey: `event:admin:${opts.eventKey}:${t.address}`,
          eventType: 'CUSTOM',
          targetAddress: t.address,
          text,
        })
      )
    )
  })
}

export function roleLabel(role: string) {
  return ROLE_LABELS[role as keyof typeof ROLE_LABELS] || role
}

/** Fire-and-forget wrapper for server actions. */
export function enqueueNotify(task: () => Promise<void>) {
  void task()
}
