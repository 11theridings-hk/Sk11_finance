import { formatHkRange, scheduleKindLabel } from '@/lib/schedule'

const BASE = `
.si-print-shell {
  box-sizing: border-box;
  margin: 0 auto;
  width: 210mm;
  min-width: 210mm;
  max-width: 210mm;
  padding: 12mm;
  background: #fff;
  color: #18181b;
  font-family: "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
  font-size: 12px;
  line-height: 1.45;
}
.si-print-shell * { box-sizing: border-box; }
.si-print-shell h1 { margin: 0; font-size: 18px; font-weight: 800; }
.si-print-shell .sub { margin-top: 4px; color: #52525b; font-size: 11px; }
.si-print-shell .meta {
  margin-top: 12px;
  border: 1px solid #e4e4e7;
  border-radius: 6px;
  padding: 10px 12px;
}
.si-print-shell .row { display: flex; gap: 8px; margin-top: 6px; }
.si-print-shell .row:first-child { margin-top: 0; }
.si-print-shell .k { width: 56px; flex-shrink: 0; color: #71717a; font-size: 11px; }
.si-print-shell .v { flex: 1; font-weight: 600; }
.si-print-shell .notes {
  margin-top: 12px;
  white-space: pre-wrap;
  border-top: 1px solid #e4e4e7;
  padding-top: 10px;
}
.si-print-shell .atts { margin-top: 14px; }
.si-print-shell .atts h2 {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 700;
  border-bottom: 2px solid #18181b;
  padding-bottom: 4px;
}
.si-print-shell .att {
  margin: 10px 0 14px;
  padding-top: 4px;
  page-break-inside: avoid;
  break-inside: avoid;
}
.si-print-shell .att img {
  display: block;
  width: auto;
  max-width: 100%;
  /* Keep one drawing on one PDF page (html2canvas slicer + data-pdf-keep) */
  max-height: 155mm;
  height: auto;
  margin: 0 auto;
  object-fit: contain;
  border: 1px solid #e4e4e7;
  border-radius: 4px;
}
.si-print-shell .att .cap {
  margin-top: 4px;
  font-size: 10px;
  color: #52525b;
}
@media print {
  .si-print-shell { width: 100%; min-width: 0; max-width: none; }
}
`

export type ScheduleItemPrintAttachment = {
  id: string
  fileUrl: string
  fileName: string | null
  sourceName: string | null
  note: string | null
}

export type ScheduleItemPrintData = {
  id: string
  kind: string
  title: string
  location: string | null
  notes: string | null
  startsAt: Date
  endsAt: Date | null
  completedAt: Date | null
  project: { code: string; title: string } | null
  attachments: ScheduleItemPrintAttachment[]
}

export default function ScheduleItemPrintDocument({ item }: { item: ScheduleItemPrintData }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: BASE }} />
      <article id="schedule-item-print-shell" className="si-print-shell">
        <h1>工作單</h1>
        <div className="sub">
          deco sys · {item.project ? `${item.project.code} · ${item.project.title}` : '未掛項目'} ·
          香港時間
        </div>

        <div className="meta">
          <div className="row">
            <div className="k">類型</div>
            <div className="v">
              {scheduleKindLabel(item.kind)}
              {item.completedAt ? ' · 已完成' : ''}
            </div>
          </div>
          <div className="row">
            <div className="k">工作</div>
            <div className="v">{item.title}</div>
          </div>
          <div className="row">
            <div className="k">時間</div>
            <div className="v">{formatHkRange(item.startsAt, item.endsAt)}</div>
          </div>
          <div className="row">
            <div className="k">地點</div>
            <div className="v">{item.location || '—'}</div>
          </div>
        </div>

        {item.notes ? (
          <div className="notes">
            <div style={{ fontWeight: 700, marginBottom: 4 }}>詳情／內容</div>
            {item.notes}
          </div>
        ) : null}

        <div className="atts">
          <h2>施工圖／附件（WebP）· {item.attachments.length} 張</h2>
          {item.attachments.length === 0 ? (
            <div className="sub">未有附件</div>
          ) : (
            item.attachments.map((att, idx) => (
              <div key={att.id} className="att" data-pdf-keep="1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={att.fileUrl} alt={att.fileName || `附件 ${idx + 1}`} />
                <div className="cap">
                  {idx + 1}. {att.sourceName || att.fileName || att.id}
                  {att.note ? ` · ${att.note}` : ''}
                </div>
              </div>
            ))
          )}
        </div>
      </article>
    </>
  )
}
