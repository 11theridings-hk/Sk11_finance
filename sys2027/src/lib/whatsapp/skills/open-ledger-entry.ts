import { canCreateLedger } from '@/lib/roles'
import { appPath } from '@/lib/app-url'
import { buildFinanceTabHref } from '@/lib/finance-tabs'
import { truncateWhatsAppText } from '@/lib/whatsapp/format-receivables-text'
import type { WhatsAppSkill } from './types'

/**
 * Upload-style skill: send web form links instead of collecting fields in chat.
 */
export const openLedgerEntrySkill: WhatsAppSkill = {
  intent: 'open_ledger_entry',
  pillar: 'upload',
  capability: null,
  label: '收支入帳（網頁）',
  shortCodes: ['U1'],
  requiresConfirm: false,
  helpText: [
    '【收支入帳】短代號 U1。回「U1」或「收支入帳」即可取得網頁連結。',
    '請在網頁填寫收入／支出並儲存；WhatsApp 不會代為輸入帳目。',
    '',
    '先回「U」／「上傳」可查看全部上傳指令清單。',
  ].join('\n'),

  async prepare(actor) {
    if (!canCreateLedger(actor)) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText:
          '你的帳號未開放「可輸入帳目」。請聯絡管理員於「用戶」頁開啟後再試。',
      }
    }

    const incomeUrl = appPath(buildFinanceTabHref('income'))
    const expenseUrl = appPath(buildFinanceTabHref('expense'))

    const replyText = truncateWhatsAppText(
      [
        '【收支入帳】',
        `用戶：${actor.name}`,
        `角色：${actor.role}`,
        '',
        '請開啟網頁填寫並儲存（WhatsApp 不代輸入／不代儲存）：',
        `· 收入入帳：${incomeUrl}`,
        `· 支出入帳：${expenseUrl}`,
        '',
        '完成後可回「幫助」或「上傳」查看其他指令。',
      ].join('\n')
    )

    return { ok: true, immediate: true, replyText }
  },

  async execute() {
    return { ok: false, replyText: '收支入帳以網頁連結完成，無需確認。' }
  },
}
