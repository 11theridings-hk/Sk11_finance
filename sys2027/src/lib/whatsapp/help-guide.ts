import type { SessionUser } from '@/lib/auth'
import { getActiveModuleIds, isModuleActive } from '@/lib/modules'
import { ROLE_LABELS, can } from '@/lib/roles'
import { getSkill, listSkillsByPillar } from '@/lib/whatsapp/skills/registry'
import type { WhatsAppIntent } from '@/lib/whatsapp/skills/types'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'

function maskPhone(digits: string) {
  const d = digits.replace(/\D/g, '')
  if (d.length < 6) return d || '—'
  return `${d.slice(0, 3)}****${d.slice(-4)}`
}

/**
 * Role-scoped WhatsApp usage guide — keep short.
 * Detail lives in「拉取」／「上傳」menus, not in this card.
 */
export async function buildHelpReply(
  actor: SessionUser,
  focus?: WhatsAppIntent,
  opts?: { phoneDigits?: string | null }
) {
  return buildRoleHelpGuide(actor, { phoneDigits: opts?.phoneDigits, focus })
}

export async function buildRoleHelpGuide(
  actor: SessionUser,
  opts?: { phoneDigits?: string | null; focus?: WhatsAppIntent }
) {
  const focus = opts?.focus
  if (focus && focus !== 'help' && focus !== 'unknown') {
    const skill = getSkill(focus)
    if (!skill) {
      return buildRoleHelpGuide(actor, { phoneDigits: opts?.phoneDigits })
    }
    if (skill.capability && !can(actor, skill.capability)) {
      return truncateWhatsAppText(
        [
          `你好 ${actor.name}。`,
          `角色：${ROLE_LABELS[actor.role]}`,
          '',
          `你的帳號無權使用「${skill.label}」。`,
          '',
          '回「P」／「拉取」或「U」／「上傳」查看操作清單。',
        ].join('\n')
      )
    }
    if (skill.moduleId && !(await isModuleActive(skill.moduleId))) {
      return truncateWhatsAppText(
        [
          `你好 ${actor.name}。`,
          '',
          `「${skill.label}」所屬板塊尚未開通或已到期。`,
          '',
          '回「P」／「U」查看目前可用指令。',
        ].join('\n')
      )
    }

    if (focus === 'pull_menu') {
      return truncateWhatsAppText(
        [
          `你好 ${actor.name}。`,
          '',
          '請直接回「P」或「拉取」，系統會列出短代號（P1、P2…）。',
        ].join('\n')
      )
    }
    if (focus === 'upload_menu') {
      return truncateWhatsAppText(
        [
          `你好 ${actor.name}。`,
          '',
          '請直接回「U」或「上傳」，系統會列出短代號（U1、U2…）。',
        ].join('\n')
      )
    }

    const code = skill.shortCodes?.[0]
    return truncateWhatsAppText(
      [
        code ? `【${code} ${skill.label}】` : `【${skill.label}】`,
        skill.helpText,
        '',
        '或回「P」／「U」查看操作清單。',
      ].join('\n')
    )
  }

  const phoneLine = opts?.phoneDigits
    ? `核對號碼：${maskPhone(opts.phoneDigits)}`
    : null

  const activeModules = await getActiveModuleIds()
  const remindSkills = listSkillsByPillar(actor, 'remind', activeModules)
  const remindLines = remindSkills
    .map((s) => {
      const code = s.shortCodes?.[0]
      return code ? `· ${code}　${s.label}` : `· ${s.label}`
    })
    .slice(0, 3)

  return truncateWhatsAppText(
    [
      `你好 ${actor.name}`,
      `角色：${ROLE_LABELS[actor.role]}`,
      phoneLine,
      '',
      '本助手只處理營運指令（自然句／粵語亦可，AI 會對應短代號；短對話會參考前文）：',
      '· P（或「拉取」）→ 報表／PDF 清單（P1–P8）',
      '· 例：睇項目財報 → P2（再補項目編號）',
      '· U（或「上傳」）→ 入帳／聯絡人／日誌（U1–U4）',
      '· PW（或「重設密碼」）→ 重設你的登入密碼',
      ...(remindLines.length ? ['', '提醒：', ...remindLines] : []),
      '',
      '不提供閒聊／私人記事。回「H」可再看此提示。',
    ]
      .filter((x): x is string => Boolean(x))
      .join('\n')
  )
}
