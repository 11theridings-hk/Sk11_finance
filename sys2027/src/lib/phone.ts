/** Normalize HK / intl phone to digits only (prefer 852…). */
export function normalizePhoneDigits(raw: string | null | undefined): string | null {
  if (!raw) return null
  let digits = String(raw).replace(/\D/g, '')
  if (!digits) return null
  if (digits.length === 8) digits = `852${digits}`
  if (digits.startsWith('00852')) digits = digits.slice(2)
  if (digits.startsWith('852') && digits.length < 11) return null
  if (digits.length < 8) return null
  return digits
}
