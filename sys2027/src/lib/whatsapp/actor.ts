import { prisma } from '@/lib/prisma'
import type { SessionUser } from '@/lib/auth'

/** Normalize inbound sender to digits-only (852…). */
export function normalizePhoneDigits(raw: string | null | undefined) {
  return String(raw || '').replace(/\D/g, '')
}

/**
 * Resolve whitelist WhatsApp sender → system user + role.
 * Only enabled USER targets with a linked userId are allowed.
 */
export async function resolveWhatsAppActor(senderPhone: string | null | undefined): Promise<
  | { ok: true; actor: SessionUser; address: string }
  | { ok: false; reason: 'missing_phone' | 'not_whitelisted' | 'user_missing'; address: string | null }
> {
  const address = normalizePhoneDigits(senderPhone)
  if (!address) return { ok: false, reason: 'missing_phone', address: null }

  const target = await prisma.whatsAppTarget.findFirst({
    where: {
      kind: 'USER',
      address,
      enabled: true,
      userId: { not: null },
    },
  })
  if (!target?.userId) {
    return { ok: false, reason: 'not_whitelisted', address }
  }

  const user = await prisma.user.findUnique({ where: { id: target.userId } })
  if (!user) {
    return { ok: false, reason: 'user_missing', address }
  }

  return {
    ok: true,
    address,
    actor: {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      canCreateLedgerEntries: user.canCreateLedgerEntries ?? true,
      isPlatformAdmin: Boolean(
        (user as { isPlatformAdmin?: boolean }).isPlatformAdmin
      ),
    },
  }
}
