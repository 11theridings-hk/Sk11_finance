/** Hong Kong wall-calendar helpers (weekends only; no public holiday table yet). */

function hkYmd(d: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0)
  return { year: get('year'), month: get('month'), day: get('day') }
}

export function hkStartOfDay(d: Date = new Date()) {
  const { year, month, day } = hkYmd(d)
  return new Date(
    `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T00:00:00+08:00`
  )
}

export function formatHkDate(d: Date | string | null | undefined) {
  if (!d) return '—'
  const date = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

/** Add N working days (Mon–Fri) from a start date in Asia/Hong_Kong. */
export function addWorkingDays(from: Date, workingDays: number) {
  const n = Math.max(0, Math.round(workingDays))
  let cursor = hkStartOfDay(from)
  let added = 0
  while (added < n) {
    cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
    const wd = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Hong_Kong',
      weekday: 'short',
    }).format(cursor)
    if (wd !== 'Sat' && wd !== 'Sun') added += 1
  }
  return cursor
}

export function isHkWeekend(d: Date) {
  const wd = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Hong_Kong',
    weekday: 'short',
  }).format(d)
  return wd === 'Sat' || wd === 'Sun'
}
