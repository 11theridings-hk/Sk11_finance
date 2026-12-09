/** Parse YYYY-MM-DD as Hong Kong calendar day start. */
export function parseHkDateInput(raw: string | null | undefined) {
  const s = String(raw || '').trim()
  if (!s) return null
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) throw new Error('日期格式無效')
  return new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00+08:00`)
}

export function requireHkDateInput(raw: string | null | undefined) {
  const d = parseHkDateInput(raw)
  if (!d) throw new Error('請填寫日期')
  return d
}

/** Today in Asia/Hong_Kong as YYYY-MM-DD. */
export function hkTodayYmd(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const y = parts.find((p) => p.type === 'year')?.value
  const m = parts.find((p) => p.type === 'month')?.value
  const d = parts.find((p) => p.type === 'day')?.value
  return `${y}-${m}-${d}`
}

/** Date → YYYY-MM-DD for `<input type="date">` (Asia/Hong_Kong). */
export function toHkDateInputValue(date: Date | string | null | undefined) {
  if (!date) return ''
  const d = typeof date === 'string' ? new Date(date) : date
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' })
}
