import { formatHkd } from '@/lib/money'
import type { EntityFinanceReport } from '@/lib/entities'

function issuedLabel(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })
}

export default function EntityFinanceReportDocument({
  data,
}: {
  data: EntityFinanceReport
}) {
  return (
    <>
      <style>{`
#entity-finance-report-shell {
  width: 210mm; max-width: 100%; margin: 0 auto; padding: 16px 18px;
  border: 1px solid #e4e4e7; background: #fff; color: #18181b;
  font-size: 12px; line-height: 1.45;
}
#entity-finance-report-shell * { box-sizing: border-box; }
#entity-finance-report-shell h1 { margin: 0; font-size: 18px; font-weight: 800; }
#entity-finance-report-shell .meta { margin-top: 6px; font-size: 11px; color: #52525b; }
#entity-finance-report-shell .cards {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 14px 0;
}
#entity-finance-report-shell .card {
  border: 1px solid #e4e4e7; border-radius: 8px; padding: 8px 10px;
}
#entity-finance-report-shell .card .l { font-size: 10px; color: #71717a; }
#entity-finance-report-shell .card .v { margin-top: 4px; font-size: 14px; font-weight: 800; }
#entity-finance-report-shell h2 {
  margin: 16px 0 8px; font-size: 13px; font-weight: 800;
  border-bottom: 1px solid #e4e4e7; padding-bottom: 4px;
}
#entity-finance-report-shell table { width: 100%; border-collapse: collapse; }
#entity-finance-report-shell th, #entity-finance-report-shell td {
  border-bottom: 1px solid #e4e4e7; padding: 6px 4px; text-align: left; vertical-align: top;
}
#entity-finance-report-shell th { font-size: 10px; color: #71717a; font-weight: 700; }
#entity-finance-report-shell .right { text-align: right; }
@media print {
  #entity-finance-report-shell { width: 100%; border: none; padding: 0; }
}
      `}</style>
      <article id="entity-finance-report-shell">
        <h1>實體財務報表</h1>
        <div className="meta">
          {data.companyName}
          <br />
          實體：{data.entity.name}
          {data.entity.code ? `（${data.entity.code}）` : ''}
          <br />
          掛鉤：
          {data.entity.bindings.length
            ? data.entity.bindings
                .map(
                  (b) =>
                    `${b.ledgerType === 'INCOME' ? '收入' : '支出'}「${b.l1Name}」`
                )
                .join('、')
            : '（無）'}
          <br />
          期間：{data.periodLabel}
          <br />
          列印時間：{issuedLabel(data.issuedAtIso)}
        </div>

        <div className="cards">
          <div className="card">
            <div className="l">Ledger 收入</div>
            <div className="v">{formatHkd(data.incomeTotal)}</div>
          </div>
          <div className="card">
            <div className="l">Ledger 支出</div>
            <div className="v">{formatHkd(data.expenseTotal)}</div>
          </div>
          <div className="card">
            <div className="l">Ledger 結餘</div>
            <div className="v">{formatHkd(data.balance)}</div>
          </div>
        </div>

        {data.openPayableTotal > 0 ? (
          <p className="meta">期間內未付應付合計：{formatHkd(data.openPayableTotal)}</p>
        ) : null}

        <h2>分類摘要</h2>
        {data.categories.length === 0 ? (
          <p className="meta">無資料</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>分類</th>
                <th className="right">收入</th>
                <th className="right">支出</th>
              </tr>
            </thead>
            <tbody>
              {data.categories.map((c) => (
                <tr key={c.category}>
                  <td>{c.category}</td>
                  <td className="right">{formatHkd(c.income)}</td>
                  <td className="right">{formatHkd(c.expense)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>明細</h2>
        {data.entries.length === 0 ? (
          <p className="meta">無資料</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>類型</th>
                <th>分類</th>
                <th>備註</th>
                <th className="right">金額</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((e) => (
                <tr key={e.id}>
                  <td>{e.dateLabel}</td>
                  <td>{e.type === 'INCOME' ? '收入' : '支出'}</td>
                  <td>{e.category || '—'}</td>
                  <td>{e.note || (e.project ? e.project.code : '—')}</td>
                  <td className="right">{e.amountLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </>
  )
}
