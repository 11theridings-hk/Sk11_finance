import type { SessionUser } from '@/lib/auth'
import { getActiveModuleIds } from '@/lib/modules'
import { ROLE_LABELS, can } from '@/lib/roles'
import { listSkillsByPillar } from '@/lib/whatsapp/skills/registry'
import type { WhatsAppIntent, WhatsAppSkill } from '@/lib/whatsapp/skills/types'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import { PLANNED_WHATSAPP_SKILLS, WHATSAPP_PILLAR_LABELS } from '@/lib/whatsapp/pillars'

const MENU_EXAMPLES: Partial<Record<WhatsAppIntent, string[]>> = {
  company_finance_report: ['P1', 'P1 本月'],
  project_finance_report: ['P2 P-2026-001'],
  list_quotes: ['P3', 'P3 Q-2026-0001'],
  payment_notice: ['P4 P-2026-001'],
  open_schedule: ['P5', 'P5 本月'],
  query_receivables: ['P6', 'P6 下月'],
  query_overdue: ['P7'],
  list_projects: ['P8'],
}

function actorCanUsePullSkill(actor: SessionUser, skill: WhatsAppSkill) {
  if (skill.intent === 'pull_menu') return false
  if (skill.capability) return can(actor, skill.capability)
  return true
}

/** Reply when user sends bare「拉取」／「報表」／P — list commands they can type next. */
export async function buildPullMenuReply(actor: SessionUser) {
  const meta = WHATSAPP_PILLAR_LABELS.pull
  const activeModules = await getActiveModuleIds()
  const skills = listSkillsByPillar(actor, 'pull', activeModules).filter((s) =>
    actorCanUsePullSkill(actor, s)
  )
  const planned = PLANNED_WHATSAPP_SKILLS.filter((p) => p.pillar === 'pull')

  const lines = [
    '【拉取清單】',
    `用戶：${actor.name}`,
    `角色：${ROLE_LABELS[actor.role]}（${actor.role}）`,
    '',
    meta.blurb,
    '',
    '請回短代號（可加參數）：',
  ]

  if (!skills.length) {
    lines.push('', '（暫無你可用的拉取指令）')
  } else {
    for (const skill of skills) {
      const code = skill.shortCodes?.[0]
      lines.push('')
      lines.push(code ? `▸ ${code}　${skill.label}` : `▸ ${skill.label}`)
      const examples = MENU_EXAMPLES[skill.intent] || []
      for (const e of examples) lines.push(`  例：${e}`)
      lines.push('  → 回覆網頁／PDF 連結（最快下載）')
    }
  }

  if (planned.length) {
    lines.push('', '· 規劃中：')
    for (const p of planned) {
      lines.push(`  · ${p.label}`)
    }
  }

  lines.push('', '回「H」或「幫助」查看提示。')

  return truncateWhatsAppText(lines.join('\n'))
}
