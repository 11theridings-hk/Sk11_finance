import { formatHkd } from '@/lib/money'

export type MyLedgerEntriesPrintData = {
  userName: string
  periodLabel: string
  typeLabel: string
  issuedAtIso: string
  incomeTotal: number
  expenseTotal: number
  rows: Array<{
    id: string
    typeLabel: string
    dateLabel: string
    amount: number
    category: string
    note: string
    projectLabel: string
  }>
}

function issuedLabel(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })
}

export default function MyLedgerEntriesDocument({
  data,
}: {
  data: MyLedgerEntriesPrintData
}) {
  return (
    <>
      <style>{`
#my-ledger-entries-shell {
  width: 210mm;
  max-width: 100%;
  margin: 0 auto;
  padding: 16px 18px;
  border: 1px solid #e4e4e7;
  background: #fff;
  color: #18181b;
  font-size: 12px;
  line-height: 1.45;
}
#my-ledger-entries-shell * { box-sizing: border-box; }
#my-ledger-entries-shell h1 { margin: 0; font-size: 18px; font-weight: 800; }
#my-ledger-entries-shell .meta { margin-top: 6px; font-size: 11px; color: #52525b; }
#my-ledger-entries-shell .sum {
  display: flex; flex-wrap: wrap; gap: 16px;
  margin: 14px 0; padding: 10px 0; border-top: 1px solid #e4e4e7; border-bottom: 1px solid #e4e4e7;
}
#my-ledger-entries-shell table { width: 100%; border-collapse: collapse; }
#my-ledger-entries-shell th, #my-ledger-entries-shell td {
  border-bottom: 1px solid #e4e4e7; padding: 6px 4px; text-align: left; vertical-align: top;
}
#my-ledger-entries-shell th { font-size: 10px; color: #71717a; font-weight: 700; }
#my-ledger-entries-shell .right { text-align: right; }
@media print {
  #my-ledger-entries-shell { width: 100%; border: none; padding: 0; }
}
      `}</style>
      <article id="my-ledger-entries-shell">
        <h1>我的帳目列表</h1>
        <div className="meta">
          建立者：{data.userName}
          <br />
          期間：{data.periodLabel} · {data.typeLabel}
          <br />
          列印時間：{issuedLabel(data.issuedAtIso)}
        </div>
        <div className="sum">
          <div>收入合計 {formatHkd(data.incomeTotal)}</div>
          <div>支出合計 {formatHkd(data.expenseTotal)}</div>
          <div>筆數 {data.rows.length}</div>
        </div>
        {data.rows.length === 0 ? (
          <p>此期間沒有帳目。</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>類型</th>
                <th>分類</th>
                <th>項目</th>
                <th>備註</th>
                <th className="right">金額</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.dateLabel}</td>
                  <td>{r.typeLabel}</td>
                  <td>{r.category}</td>
                  <td>{r.projectLabel}</td>
                  <td>{r.note || '—'}</td>
                  <td className="right">{formatHkd(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </>
  )
}
