import type { SessionUser } from '@/lib/auth'
import type { ModuleId } from '@/lib/modules/catalog'
import type { Capability } from '@/lib/roles'
import type { WhatsAppPillar } from '@/lib/whatsapp/pillars'

export type WhatsAppIntent =
  | 'create_contact'
  | 'record_payment'
  | 'add_project_update'
  | 'query_receivables'
  | 'query_overdue'
  | 'payment_notice'
  | 'remind_receivables'
  | 'list_projects'
  | 'list_quotes'
  | 'open_schedule'
  | 'project_finance_report'
  | 'company_finance_report'
  | 'pull_menu'
  | 'upload_menu'
  | 'open_ledger_entry'
  | 'reset_password'
  | 'help'
  | 'unknown'

export type AnalyzeResult = {
  intent: WhatsAppIntent
  /** Confidence 0–1 from model or heuristic */
  confidence: number
  fields: Record<string, unknown>
  /** Missing required field keys for this intent */
  missing: string[]
  /** Short note for logs / debug */
  notes?: string
}

export type SkillPreview = {
  ok: true
  immediate?: false
  intent: WhatsAppIntent
  payload: Record<string, unknown>
  previewText: string
}

/** Read-only / query skills: reply immediately, no confirm step. */
export type SkillImmediate = {
  ok: true
  immediate: true
  replyText: string
}

export type SkillNeedInfo = {
  ok: false
  kind: 'need_info' | 'forbidden' | 'unsupported'
  replyText: string
}

export type SkillPrepareResult = SkillPreview | SkillImmediate | SkillNeedInfo

export type SkillExecuteResult = {
  ok: boolean
  replyText: string
}

export type WhatsAppSkill = {
  intent: WhatsAppIntent
  /** One of the three product pillars */
  pillar: WhatsAppPillar
  /** Capability checked before prepare/execute — same matrix as web UI */
  capability: Capability | null
  /** Business module required in addition to WhatsApp channel being on */
  moduleId?: ModuleId | null
  label: string
  /**
   * Short codes users can type instead of the full Chinese command.
   * First entry is the canonical code shown in menus (e.g. P1, U1).
   */
  shortCodes?: string[]
  helpText: string
  /** Default true for writes; set false for queries */
  requiresConfirm?: boolean
  prepare: (actor: SessionUser, analysis: AnalyzeResult) => Promise<SkillPrepareResult>
  execute: (actor: SessionUser, payload: Record<string, unknown>) => Promise<SkillExecuteResult>
}
