import { can } from '@/lib/roles'
import { createContactRecord, CONTACT_CAPABILITY, normalizeContactInput } from '@/lib/contacts'
import type { AnalyzeResult, WhatsAppSkill } from './types'

function contactPreviewLines(fields: Record<string, unknown>) {
  const data = normalizeContactInput(fields as Parameters<typeof normalizeContactInput>[0])
  return [
    `公司：${data.companyName || '（無）'}`,
    `聯絡人：${data.name || '（缺）'}`,
    `電話：${data.phone || '（無）'}`,
    `Email：${data.email || '（無）'}`,
    `備註：${data.note || '（無）'}`,
  ].join('\n')
}

export const createContactSkill: WhatsAppSkill = {
  intent: 'create_contact',
  pillar: 'upload',
  capability: CONTACT_CAPABILITY,
  label: '新建聯絡人',
  shortCodes: ['U2'],
  helpText: [
    '【新建聯絡人】短代號 U2。請一次傳齊資料，例如：',
    'U2',
    '公司名 ABC Co. Ltd',
    '聯絡人 Alex 曾',
    '電話 1234 5678',
    'Email alex@example.com',
    '',
    '系統會先回摘要，你回「確認」才會儲存；回「取消」作廢。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    if (!can(actor, CONTACT_CAPABILITY)) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權新建聯絡人（需要業務員／財務員／管理員角色）。',
      }
    }

    const data = normalizeContactInput(analysis.fields as Parameters<typeof normalizeContactInput>[0])
    if (!data.name) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `${createContactSkill.helpText}\n\n（尚缺：聯絡人姓名）`,
      }
    }

    const previewBody = contactPreviewLines(data)
    return {
      ok: true,
      intent: 'create_contact',
      payload: data as unknown as Record<string, unknown>,
      previewText: `將新建聯絡人：\n${previewBody}\n\n回「確認」儲存，回「取消」作廢。`,
    }
  },

  async execute(actor, payload) {
    try {
      const contact = await createContactRecord(actor, payload)
      return {
        ok: true,
        replyText: `已新建聯絡人「${contact.name}」${contact.companyName ? `（${contact.companyName}）` : ''}。`,
      }
    } catch (err) {
      return {
        ok: false,
        replyText: err instanceof Error ? err.message : '新建聯絡人失敗',
      }
    }
  },
}
