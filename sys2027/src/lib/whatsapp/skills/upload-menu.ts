import { buildUploadMenuReply } from '@/lib/whatsapp/upload-menu'
import type { WhatsAppSkill } from './types'

export const uploadMenuSkill: WhatsAppSkill = {
  intent: 'upload_menu',
  pillar: 'upload',
  capability: null,
  label: '上傳清單',
  shortCodes: ['U', '上傳'],
  requiresConfirm: false,
  helpText: [
    '回「U」或「上傳」即可取得你可用的上傳指令。',
    '清單內每項有短代號（如 U1、U2）；回代號即可，例如「U1」開收支入帳連結。',
  ].join('\n'),

  async prepare(actor) {
    return {
      ok: true,
      immediate: true,
      replyText: await buildUploadMenuReply(actor),
    }
  },

  async execute() {
    return { ok: false, replyText: '上傳清單無需確認。' }
  },
}
