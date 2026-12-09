/**
 * Reminder delivery channels — WhatsApp live path exists; EMAIL reserved for Resend.
 * Cron / rule engines should write ReminderDispatchLog with channel+provider,
 * then call the matching sender. Do not hard-code only WhatsApp in new schedule rules.
 */

export type ReminderChannelCode = 'WHATSAPP' | 'EMAIL'

export const REMINDER_CHANNELS: Array<{
  code: ReminderChannelCode
  label: string
  provider: string
  ready: boolean
  notes: string
}> = [
  {
    code: 'WHATSAPP',
    label: 'WhatsApp',
    provider: 'whatsapp_gateway',
    ready: true,
    notes: '經 Cloud Gateway POST /v1/messages；需 WA_PROJECT_TOKEN',
  },
  {
    code: 'EMAIL',
    label: 'Email（Resend）',
    provider: 'resend',
    ready: false,
    notes: '預留：之後用 RESEND_API_KEY 寄出；尚未接線',
  },
]

export function reminderProviderFor(channel: ReminderChannelCode) {
  return REMINDER_CHANNELS.find((c) => c.code === channel)?.provider || 'unknown'
}
