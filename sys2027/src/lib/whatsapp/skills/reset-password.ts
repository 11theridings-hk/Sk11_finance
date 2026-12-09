import { randomBytes } from 'crypto'
import { hashPassword } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { enqueueNotify, notifyAdmins } from '@/lib/reminders/event-notify'
import type { AnalyzeResult, WhatsAppSkill } from './types'

const MIN_PASSWORD_LEN = 8

/** Avoid ambiguous 0/O, 1/l/I for WhatsApp readability. */
function generateTempPassword(length = 12) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = randomBytes(length)
  let out = ''
  for (const b of bytes) out += alphabet[b % alphabet.length]
  return out
}

function resolveNewPassword(fields: Record<string, unknown>): {
  password: string
  generated: boolean
  error?: string
} {
  const raw = String(fields.password || fields.newPassword || '').trim()
  if (!raw) {
    return { password: generateTempPassword(), generated: true }
  }
  if (/\s/.test(raw)) {
    return {
      password: '',
      generated: false,
      error: '新密碼不可含空白。請用一串連續字元（最少 8 位）。',
    }
  }
  if (raw.length < MIN_PASSWORD_LEN) {
    return {
      password: '',
      generated: false,
      error: `新密碼最少 ${MIN_PASSWORD_LEN} 位（而家 ${raw.length} 位）。`,
    }
  }
  return { password: raw, generated: false }
}

/**
 * Self-service password reset over WhatsApp.
 * Security: only the whitelist-bound phone → linked user can reset that same account.
 * Never accepts another userId; confirm-before-write; admins notified without the new password.
 */
export const resetPasswordSkill: WhatsAppSkill = {
  intent: 'reset_password',
  pillar: 'upload',
  capability: null,
  label: '重設登入密碼',
  shortCodes: ['PW', '重設密碼'],
  requiresConfirm: true,
  helpText: [
    '【重設登入密碼】短代號 PW。只可重設「此 WhatsApp 號碼已綁定」的自己帳號。',
    '',
    '例：',
    '· PW　　　　　→ 系統產生臨時密碼，回「確認」後生效',
    '· PW 你的新密碼　→ 使用你指定的密碼（最少 8 位、無空白）',
    '· 重設密碼',
    '',
    '回「確認」才會改密碼；回「取消」作廢。管理員會收到重設通知（不含新密碼）。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    const resolved = resolveNewPassword(analysis.fields)
    if (resolved.error) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `${resetPasswordSkill.helpText}\n\n（${resolved.error}）`,
      }
    }

    const user = await prisma.user.findUnique({
      where: { id: actor.userId },
      select: { id: true, email: true, name: true },
    })
    if (!user) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '找不到綁定用戶，請聯絡管理員。',
      }
    }

    const modeLine = resolved.generated
      ? '模式：系統產生臨時密碼'
      : '模式：使用你提供的新密碼'

    return {
      ok: true,
      intent: 'reset_password',
      payload: {
        password: resolved.password,
        generated: resolved.generated,
      },
      previewText: [
        '【重設登入密碼 — 待確認】',
        `帳號：${user.email}`,
        `姓名：${user.name}`,
        modeLine,
        `新密碼：${resolved.password}`,
        '',
        '回「確認」立即生效；回「取消」作廢。',
        '生效後請用新密碼登入網頁，並可刪除此對話中的密碼訊息。',
      ].join('\n'),
    }
  },

  async execute(actor, payload) {
    const password = String(payload.password || '').trim()
    if (password.length < MIN_PASSWORD_LEN) {
      return { ok: false, replyText: '待確認的密碼已失效，請重新發送 PW。' }
    }

    try {
      const passwordHash = await hashPassword(password)
      const user = await prisma.user.update({
        where: { id: actor.userId },
        data: { passwordHash },
        select: { id: true, email: true, name: true },
      })

      await writeAudit({
        entityType: 'User',
        entityId: user.id,
        action: 'PASSWORD',
        summary: `WhatsApp 自助重設密碼 ${user.email}`,
        actorId: actor.userId,
        payload: { channel: 'whatsapp', generated: Boolean(payload.generated) },
      })

      enqueueNotify(() =>
        notifyAdmins({
          eventKey: `password-reset:${user.id}:${Date.now()}`,
          headline: '【用戶密碼】WhatsApp 自助重設',
          lines: [`帳號：${user.email}`, `姓名：${user.name}`],
          linkPath: '/settings/users',
          actorName: actor.name,
        })
      )

      return {
        ok: true,
        replyText: [
          '已重設登入密碼。',
          `帳號：${user.email}`,
          `新密碼：${password}`,
          '',
          '請用此密碼登入網頁。建議登入後妥善保管，並刪除本對話中含密碼的訊息。',
        ].join('\n'),
      }
    } catch (err) {
      return {
        ok: false,
        replyText: err instanceof Error ? err.message : '重設密碼失敗',
      }
    }
  },
}
