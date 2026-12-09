export const SCHEDULE_KINDS = [
  { value: 'SET', label: 'Set／進場搭建' },
  { value: 'STRIKE', label: '拆卸／離場' },
  { value: 'SHOW', label: '演出／活動進行' },
  { value: 'DELIVERY', label: '送貨／物料' },
  { value: 'OTHER', label: '其他工作' },
] as const

export type ScheduleKind = (typeof SCHEDULE_KINDS)[number]['value']

export function scheduleKindLabel(kind: string) {
  return SCHEDULE_KINDS.find((k) => k.value === kind)?.label || kind || '其他工作'
}

/** Parse datetime-local as Asia/Hong_Kong wall time. */
export function parseHkDatetimeLocal(raw: string): Date {
  const value = String(raw || '').trim()
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/)
  if (!m) throw new Error('請填寫有效的日期時間')
  return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`)
}

export function toHkDatetimeLocal(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00'
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

export function formatHkRange(startsAt: Date, endsAt: Date | null) {
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }
  const start = startsAt.toLocaleString('zh-HK', opts)
  if (!endsAt) return start
  const sameDay =
    toHkDatetimeLocal(startsAt).slice(0, 10) === toHkDatetimeLocal(endsAt).slice(0, 10)
  if (sameDay) {
    const endTime = endsAt.toLocaleString('zh-HK', {
      timeZone: 'Asia/Hong_Kong',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    return `${start} – ${endTime}`
  }
  return `${start} – ${endsAt.toLocaleString('zh-HK', opts)}`
}
