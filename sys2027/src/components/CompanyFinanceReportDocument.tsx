import { formatHkd } from '@/lib/money'
import type { CompanyFinanceReport } from '@/lib/company-finance-report'

function issuedLabel(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })
}

export default function CompanyFinanceReportDocument({
  data,
}: {
  data: CompanyFinanceReport
}) {
  return (
    <>
      <style>{`
#company-finance-report-shell {
  width: 210mm; max-width: 100%; margin: 0 auto; padding: 16px 18px;
  border: 1px solid #e4e4e7; background: #fff; color: #18181b;
  font-size: 12px; line-height: 1.45;
}
#company-finance-report-shell * { box-sizing: border-box; }
#company-finance-report-shell h1 { margin: 0; font-size: 18px; font-weight: 800; }
#company-finance-report-shell .meta { margin-top: 6px; font-size: 11px; color: #52525b; }
#company-finance-report-shell .cards {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 14px 0;
}
#company-finance-report-shell .card {
  border: 1px solid #e4e4e7; border-radius: 8px; padding: 8px 10px;
}
#company-finance-report-shell .card .l { font-size: 10px; color: #71717a; }
#company-finance-report-shell .card .v { margin-top: 4px; font-size: 14px; font-weight: 800; }
#company-finance-report-shell h2 {
  margin: 16px 0 8px; font-size: 13px; font-weight: 800;
  border-bottom: 1px solid #e4e4e7; padding-bottom: 4px;
}
#company-finance-report-shell table { width: 100%; border-collapse: collapse; }
#company-finance-report-shell th, #company-finance-report-shell td {
  border-bottom: 1px solid #e4e4e7; padding: 6px 4px; text-align: left; vertical-align: top;
}
#company-finance-report-shell th { font-size: 10px; color: #71717a; font-weight: 700; }
#company-finance-report-shell .right { text-align: right; }
@media print {
  #company-finance-report-shell { width: 100%; border: none; padding: 0; }
}
      `}</style>
      <article id="company-finance-report-shell">
        <h1>公司財務報表</h1>
        <div className="meta">
          {data.companyName}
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

        <div className="cards">
          <div className="card">
            <div className="l">項目相關（收／支）</div>
            <div className="v">
              {formatHkd(data.projectIncome)} / {formatHkd(data.projectExpense)}
            </div>
          </div>
          <div className="card">
            <div className="l">公司恆常（收／支）</div>
            <div className="v">
              {formatHkd(data.companyIncome)} / {formatHkd(data.companyExpense)}
            </div>
          </div>
          <div className="card">
            <div className="l">其中應收收款／其他收入</div>
            <div className="v">
              {formatHkd(data.collectionIncome)} / {formatHkd(data.otherIncome)}
            </div>
          </div>
        </div>

        <h2>應收／應付概況（截至列印，非僅本期間）</h2>
        <div className="cards">
          <div className="card">
            <div className="l">應收合計</div>
            <div className="v">{formatHkd(data.arBilled)}</div>
          </div>
          <div className="card">
            <div className="l">已收合計</div>
            <div className="v">{formatHkd(data.arCollected)}</div>
          </div>
          <div className="card">
            <div className="l">未收合計</div>
            <div className="v">{formatHkd(data.arOutstanding)}</div>
          </div>
        </div>
        <div className="cards">
          <div className="card">
            <div className="l">應付未付合計</div>
            <div className="v">{formatHkd(data.openPayableTotal)}</div>
          </div>
        </div>

        <h2>分類彙總</h2>
        {data.categories.length === 0 ? (
          <p>此期間無分類資料。</p>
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

        <h2>明細（{data.rows.length} 筆）</h2>
        {data.rows.length === 0 ? (
          <p>此期間沒有 Ledger 紀錄。</p>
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
                  <td>
                    {r.typeLabel}
                    {r.reducesReceivable ? '／應收' : ''}
                  </td>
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
