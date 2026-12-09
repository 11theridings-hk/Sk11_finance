import type { SessionUser } from '@/lib/auth'
import { getActiveModuleIds } from '@/lib/modules'
import { ROLE_LABELS, can, canCreateLedger } from '@/lib/roles'
import { listSkillsByPillar } from '@/lib/whatsapp/skills/registry'
import type { WhatsAppIntent, WhatsAppSkill } from '@/lib/whatsapp/skills/types'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import { PLANNED_WHATSAPP_SKILLS, WHATSAPP_PILLAR_LABELS } from '@/lib/whatsapp/pillars'

const MENU_EXAMPLES: Partial<Record<WhatsAppIntent, string[]>> = {
  open_ledger_entry: ['U1'],
  create_contact: ['U2', 'U2＋公司／聯絡人／電話'],
  record_payment: ['U3', 'U3＋項目／金額'],
  add_project_update: ['U4 P-xxx 內容…'],
}

function actorCanUseUploadSkill(actor: SessionUser, skill: WhatsAppSkill) {
  if (skill.intent === 'upload_menu') return false
  // Account self-service lives in help (PW), not the upload ops list.
  if (skill.intent === 'reset_password') return false
  if (skill.intent === 'open_ledger_entry') return canCreateLedger(actor)
  if (skill.capability) return can(actor, skill.capability)
  return true
}

/** Reply when user sends bare「上傳」／U — list commands they can type next. */
export async function buildUploadMenuReply(actor: SessionUser) {
  const meta = WHATSAPP_PILLAR_LABELS.upload
  const activeModules = await getActiveModuleIds()
  const skills = listSkillsByPillar(actor, 'upload', activeModules).filter((s) =>
    actorCanUseUploadSkill(actor, s)
  )
  const planned = PLANNED_WHATSAPP_SKILLS.filter((p) => p.pillar === 'upload')

  const lines = [
    '【上傳清單】',
    `用戶：${actor.name}`,
    `角色：${ROLE_LABELS[actor.role]}（${actor.role}）`,
    '',
    meta.blurb,
    '',
    '請回短代號：',
  ]

  if (!skills.length) {
    lines.push('', '（暫無你可用的上傳指令）')
  } else {
    for (const skill of skills) {
      const code = skill.shortCodes?.[0]
      lines.push('')
      lines.push(code ? `▸ ${code}　${skill.label}` : `▸ ${skill.label}`)
      const examples = MENU_EXAMPLES[skill.intent] || []
      for (const e of examples) lines.push(`  例：${e}`)
      if (skill.intent === 'open_ledger_entry') {
        lines.push('  → 回覆網頁入帳連結（不在對話輸入金額）')
      } else if (skill.requiresConfirm !== false) {
        lines.push('  → WhatsApp 摘要後回「確認」才寫入')
      }
    }
  }

  if (planned.length) {
    lines.push('', '· 規劃中（稍後同樣以清單／連結方式）：')
    for (const p of planned) {
      lines.push(`  · ${p.label}`)
    }
  }

  lines.push('', '回「H」或「幫助」查看提示。')

  return truncateWhatsAppText(lines.join('\n'))
}
