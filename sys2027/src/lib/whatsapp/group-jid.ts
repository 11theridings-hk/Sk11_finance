/** Normalize WhatsApp group JID; empty → null. */
export function normalizeGroupJid(raw: string | null | undefined) {
  const s = String(raw || '').trim()
  if (!s) return null
  const lower = s.toLowerCase()
  if (!lower.endsWith('@g.us')) {
    throw new Error('群組 JID 須以 @g.us 結尾（例如 120363…@g.us）')
  }
  // Keep digits-before-@; Gateway expects full JID.
  return lower
}
