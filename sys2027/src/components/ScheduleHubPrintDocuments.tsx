import { formatHkRange } from '@/lib/schedule'
import type { ScheduleHubItem } from '@/lib/schedule-hub'
import { calendarCellsForMonth, groupScheduleByHkDay, hkParts } from '@/lib/schedule-hub'

const BASE = `
.sched-print-shell {
  box-sizing: border-box;
  margin: 0 auto;
  width: 210mm;
  min-width: 210mm;
  max-width: 210mm;
  padding: 12mm;
  background: #fff;
  color: #18181b;
  font-family: "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
  font-size: 11px;
  line-height: 1.4;
}
.sched-print-shell * { box-sizing: border-box; }
.sched-print-shell h1 { margin: 0; font-size: 18px; font-weight: 800; }
.sched-print-shell .sub { margin-top: 4px; color: #52525b; font-size: 11px; }
.sched-print-shell table { width: 100%; border-collapse: collapse; margin-top: 12px; }
.sched-print-shell th, .sched-print-shell td {
  border-bottom: 1px solid #e4e4e7;
  padding: 6px 4px;
  text-align: left;
  vertical-align: top;
}
.sched-print-shell th { font-size: 10px; color: #71717a; border-bottom: 2px solid #18181b; }
.sched-print-shell .cal {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 3px;
  margin-top: 10px;
}
.sched-print-shell .cal-h {
  text-align: center;
  font-size: 9px;
  font-weight: 700;
  color: #71717a;
  padding: 2px 0;
}
.sched-print-shell .cell {
  min-height: 28mm;
  border: 1px solid #e4e4e7;
  padding: 3px;
  border-radius: 2px;
}
.sched-print-shell .cell.empty { background: #fafafa; border-color: transparent; }
.sched-print-shell .d { font-size: 10px; font-weight: 700; }
.sched-print-shell .chip {
  margin-top: 2px;
  font-size: 8px;
  line-height: 1.2;
  background: #f5f3ff;
  color: #4c1d95;
  padding: 1px 2px;
  border-radius: 2px;
  overflow: hidden;
}
@media print {
  .sched-print-shell { width: 100%; min-width: 0; max-width: none; }
}
`

export function ScheduleListPrintDocument({
  label,
  items,
}: {
  label: string
  items: ScheduleHubItem[]
}) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: BASE }} />
      <article id="schedule-list-print-shell" className="sched-print-shell">
        <h1>工作排程列表</h1>
        <div className="sub">deco sys · {label} · 共 {items.length} 項 · 香港時間</div>
        <table>
          <thead>
            <tr>
              <th style={{ width: '22%' }}>時間</th>
              <th style={{ width: '14%' }}>類型</th>
              <th>工作</th>
              <th style={{ width: '22%' }}>項目</th>
              <th style={{ width: '16%' }}>地點</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={5}>此範圍沒有工作。</td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td>{formatHkRange(item.startsAt, item.endsAt)}</td>
                  <td>{item.kindLabel}</td>
                  <td>
                    {item.title}
                    {item.completedAt ? '（已完成）' : ''}
                    {item.notes ? (
                      <div style={{ color: '#52525b', marginTop: 2 }}>{item.notes}</div>
                    ) : null}
                  </td>
                  <td>{item.project ? `${item.project.code} ${item.project.title}` : '—'}</td>
                  <td>{item.location || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </article>
    </>
  )
}

export function ScheduleCalendarPrintDocument({
  year,
  month,
  label,
  items,
}: {
  year: number
  month: number
  label: string
  items: ScheduleHubItem[]
}) {
  const cells = calendarCellsForMonth(year, month)
  const byDay = groupScheduleByHkDay(items)
  // If range spans multiple months, still print the primary month grid + note
  const p = items[0] ? hkParts(items[0].startsAt) : { year, month, day: 1 }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: BASE }} />
      <article id="schedule-calendar-print-shell" className="sched-print-shell">
        <h1>工作排程月曆</h1>
        <div className="sub">
          deco sys · {label} · {year}/{String(month).padStart(2, '0')} · TimeTree 式總覽 · 香港時間
        </div>
        <div className="cal">
          {['日', '一', '二', '三', '四', '五', '六'].map((d) => (
            <div key={d} className="cal-h">
              {d}
            </div>
          ))}
          {cells.map((cell, idx) => {
            if (!cell.date) return <div key={`e-${idx}`} className="cell empty" />
            const dayItems = byDay.get(cell.date) || []
            return (
              <div key={cell.date} className="cell">
                <div className="d">{cell.day}</div>
                {dayItems.slice(0, 5).map((item) => (
                  <div key={item.id} className="chip">
                    {item.kindLabel} {item.title}
                    {item.project ? ` · ${item.project.code}` : ''}
                  </div>
                ))}
                {dayItems.length > 5 ? <div className="chip">+{dayItems.length - 5}</div> : null}
              </div>
            )
          })}
        </div>
        {items.length > 0 && (p.year !== year || p.month !== month) ? (
          <p className="sub" style={{ marginTop: 10 }}>
            注意：篩選範圍可能跨月；本頁月曆以 {year}/{month} 為主。完整清單請用「列表 PDF」。
          </p>
        ) : null}
      </article>
    </>
  )
}
