import { can } from '@/lib/roles'
import type { SessionUser } from '@/lib/auth'
import type { ModuleId } from '@/lib/modules/catalog'
import type { WhatsAppPillar } from '@/lib/whatsapp/pillars'
import { createContactSkill } from './create-contact'
import { queryReceivablesSkill } from './query-receivables'
import { queryOverdueSkill } from './query-overdue'
import { paymentNoticeSkill } from './payment-notice'
import { remindReceivablesSkill } from './remind-receivables'
import { recordPaymentSkill } from './record-payment'
import { addProjectUpdateSkill } from './add-project-update'
import { listProjectsSkill } from './list-projects'
import { listQuotesSkill } from './list-quotes'
import { openScheduleSkill } from './open-schedule'
import { projectFinanceReportSkill } from './project-finance-report'
import { companyFinanceReportSkill } from './company-finance-report'
import { pullMenuSkill } from './pull-menu'
import { uploadMenuSkill } from './upload-menu'
import { openLedgerEntrySkill } from './open-ledger-entry'
import { resetPasswordSkill } from './reset-password'
import type { WhatsAppIntent, WhatsAppSkill } from './types'

function withModule(skill: WhatsAppSkill, moduleId: ModuleId | null): WhatsAppSkill {
  return { ...skill, moduleId }
}

const skills: WhatsAppSkill[] = [
  withModule(pullMenuSkill, null),
  withModule(uploadMenuSkill, null),
  withModule(remindReceivablesSkill, 'finance'),
  withModule(queryReceivablesSkill, 'finance'),
  withModule(queryOverdueSkill, 'finance'),
  withModule(paymentNoticeSkill, 'finance'),
  withModule(projectFinanceReportSkill, 'finance'),
  withModule(companyFinanceReportSkill, 'finance'),
  withModule(openScheduleSkill, 'quotes-ops'),
  withModule(listProjectsSkill, 'quotes-ops'),
  withModule(listQuotesSkill, 'quotes-ops'),
  withModule(openLedgerEntrySkill, 'finance'),
  withModule(createContactSkill, 'quotes-ops'),
  withModule(recordPaymentSkill, 'finance'),
  withModule(addProjectUpdateSkill, 'quotes-ops'),
  withModule(resetPasswordSkill, null),
]

export function getSkill(intent: WhatsAppIntent): WhatsAppSkill | null {
  return skills.find((s) => s.intent === intent) ?? null
}

/** All registered skills (no capability filter) — used for short-code lookup. */
export function listAllSkills(): WhatsAppSkill[] {
  return skills.slice()
}

export function listSkillsForActor(
  actor: SessionUser,
  activeModules?: ReadonlySet<ModuleId> | 'all'
) {
  return skills.filter((s) => {
    if (s.capability && !can(actor, s.capability)) return false
    if (!s.moduleId) return true
    if (!activeModules || activeModules === 'all') return true
    return activeModules.has(s.moduleId)
  })
}

export function listSkillsByPillar(
  actor: SessionUser,
  pillar: WhatsAppPillar,
  activeModules?: ReadonlySet<ModuleId> | 'all'
): WhatsAppSkill[] {
  return listSkillsForActor(actor, activeModules).filter((s) => s.pillar === pillar)
}
