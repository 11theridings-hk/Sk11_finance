import { buildPullMenuReply } from '@/lib/whatsapp/pull-menu'
import type { WhatsAppSkill } from './types'

export const pullMenuSkill: WhatsAppSkill = {
  intent: 'pull_menu',
  pillar: 'pull',
  capability: null,
  label: '拉取清單',
  shortCodes: ['P', '拉取', '報表'],
  requiresConfirm: false,
  helpText: [
    '回「P」、「拉取」或「報表」即可取得你可用的拉取指令。',
    '清單內每項有短代號（如 P1、P2）；回代號＋參數即可，例如「P1」「P2 P-2026-001」。',
  ].join('\n'),

  async prepare(actor) {
    return {
      ok: true,
      immediate: true,
      replyText: await buildPullMenuReply(actor),
    }
  },

  async execute() {
    return { ok: false, replyText: '拉取清單無需確認。' }
  },
}
