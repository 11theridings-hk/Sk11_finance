import type { ProjectFinanceReport } from '@/lib/project-finance-report'
import { formatHkd } from '@/lib/money'

const css = `
#project-finance-report-shell {
  width: 720px;
  max-width: 100%;
  margin: 0 auto;
  padding: 28px 32px 40px;
  background: #fff;
  color: #18181b;
  font-family: "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif;
  font-size: 12px;
  line-height: 1.45;
  border: 1px solid #e4e4e7;
}
#project-finance-report-shell * { box-sizing: border-box; }
#project-finance-report-shell .top { display: flex; justify-content: space-between; gap: 12px; }
#project-finance-report-shell .company { font-size: 15px; font-weight: 800; }
#project-finance-report-shell .meta { margin-top: 4px; font-size: 10px; color: #52525b; }
#project-finance-report-shell .mark { text-align: right; }
#project-finance-report-shell .mark .t { font-size: 16px; font-weight: 800; }
#project-finance-report-shell h2 {
  margin: 18px 0 8px;
  font-size: 12px;
  font-weight: 800;
  border-bottom: 1px solid #e4e4e7;
  padding-bottom: 4px;
}
#project-finance-report-shell table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 4px;
}
#project-finance-report-shell th, #project-finance-report-shell td {
  padding: 6px 4px;
  border-bottom: 1px solid #f4f4f5;
  text-align: left;
  vertical-align: top;
}
#project-finance-report-shell th {
  font-size: 10px;
  color: #71717a;
  font-weight: 700;
}
#project-finance-report-shell .right { text-align: right; }
#project-finance-report-shell .sum {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  font-weight: 700;
}
#project-finance-report-shell .cards {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 10px;
}
#project-finance-report-shell .card {
  border: 1px solid #e4e4e7;
  border-radius: 8px;
  padding: 10px;
}
#project-finance-report-shell .card .l { font-size: 10px; color: #71717a; }
#project-finance-report-shell .card .v { margin-top: 4px; font-size: 14px; font-weight: 800; }
#project-finance-report-shell .note {
  margin-top: 12px;
  font-size: 10px;
  color: #71717a;
}
#project-finance-report-shell .footer {
  margin-top: 20px;
  padding-top: 8px;
  border-top: 1px solid #e4e4e7;
  font-size: 10px;
  color: #71717a;
}
@media print {
  #project-finance-report-shell { width: 100%; border: none; }
}
`

export default function ProjectFinanceReportDocument({
  data,
}: {
  data: ProjectFinanceReport
}) {
  const money = (n: number | null | undefined) => formatHkd(Number(n) || 0)
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <article id="project-finance-report-shell">
        <div className="top">
          <div>
            <div className="company">{data.company?.companyName || '本公司'}</div>
            <div className="meta">
              {[data.company?.address, data.company?.phone, data.company?.email]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <div className="meta" style={{ marginTop: 8 }}>
              項目 {data.project.code} · {data.project.title}
              <br />
              狀態 {data.project.statusLabel}
              {data.quoteNumber ? ` · 報價 ${data.quoteNumber}` : ''}
              <br />
              客戶{' '}
              {data.customer?.companyName
                ? `${data.customer.companyName}／${data.customer.name}`
                : data.customer?.name || '—'}
            </div>
          </div>
          <div className="mark">
            <div className="t">項目財務報告</div>
            <div className="meta">發出日 {data.issuedAtLabel}</div>
          </div>
        </div>

        <div className="cards">
          <div className="card">
            <div className="l">合約合計（報價＋已確認後加）</div>
            <div className="v">{money(data.contractTotal)}</div>
          </div>
          <div className="card">
            <div className="l">已收／尚欠</div>
            <div className="v">
              {money(data.receivableCollected)} / {money(data.receivableOutstanding)}
            </div>
          </div>
          <div className="card">
            <div className="l">項目支出（Ledger）</div>
            <div className="v">{money(data.ledgerExpense)}</div>
          </div>
          <div className="card">
            <div className="l">其中應付未付</div>
            <div className="v">{money(data.openPayableTotal)}</div>
          </div>
          <div className="card">
            <div className="l">現金盈虧估算（已確認收入−支出）</div>
            <div className="v">{money(data.cashProfit)}</div>
          </div>
        </div>

        <h2>一、原報價項目</h2>
        {data.quoteLines.length === 0 ? (
          <p className="note">無報價明細</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>項目</th>
                <th className="right">數量</th>
                <th className="right">單價</th>
                <th className="right">金額</th>
              </tr>
            </thead>
            <tbody>
              {data.quoteLines.map((l) => (
                <tr key={l.id}>
                  <td>{l.description}</td>
                  <td className="right">{l.quantity}</td>
                  <td className="right">{money(l.unitPrice)}</td>
                  <td className="right">{money(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="sum">
          <span>報價小計</span>
          <span>{money(data.quoteTotal)}</span>
        </div>

        <h2>二、已確認後加／減單</h2>
        {data.confirmedChangeOrders.length === 0 ? (
          <p className="note">無已確認變更</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>編號／標題</th>
                <th>類型</th>
                <th className="right">金額</th>
              </tr>
            </thead>
            <tbody>
              {data.confirmedChangeOrders.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.number} · {c.title}
                  </td>
                  <td>{c.type}</td>
                  <td className="right">
                    {c.amountDelta >= 0 ? '+' : ''}
                    {money(c.amountDelta)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="sum">
          <span>變更淨額</span>
          <span>
            {data.changeDelta >= 0 ? '+' : ''}
            {money(data.changeDelta)}
          </span>
        </div>
        <div className="sum">
          <span>合約合計</span>
          <span>{money(data.contractTotal)}</span>
        </div>

        <h2>三、應收期數</h2>
        {data.receivables.length === 0 ? (
          <p className="note">無應收期數</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>期數</th>
                <th>到期</th>
                <th>狀態</th>
                <th className="right">應收</th>
                <th className="right">已付</th>
                <th className="right">尚欠</th>
              </tr>
            </thead>
            <tbody>
              {data.receivables.map((r) => (
                <tr key={r.id}>
                  <td>{r.label}</td>
                  <td>{r.dueDateLabel}</td>
                  <td>{r.status}</td>
                  <td className="right">{money(r.amount)}</td>
                  <td className="right">{money(r.paidAmount)}</td>
                  <td className="right">{money(r.remaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>四、收款紀錄</h2>
        {data.payments.length === 0 ? (
          <p className="note">
            尚無獨立 Payment 紀錄（若應收已填已付金額，會反映於上方「已付」；完整入帳屬 Phase 4）。
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>對應期數</th>
                <th>方法</th>
                <th className="right">金額</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td>{p.paidAtLabel}</td>
                  <td>{p.receivableLabel}</td>
                  <td>{p.method || '—'}</td>
                  <td className="right">{money(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>五、項目收支（Ledger）</h2>
        {data.ledger.length === 0 ? (
          <p className="note">尚無掛於此項目的 Ledger 收入／支出（可於財務模組入帳後再生成報告）。</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>類型</th>
                <th>類別</th>
                <th>備註</th>
                <th className="right">金額</th>
              </tr>
            </thead>
            <tbody>
              {data.ledger.map((e) => (
                <tr key={e.id}>
                  <td>{e.dateLabel}</td>
                  <td>
                    {e.type === 'INCOME'
                      ? e.reducesReceivable
                        ? '收入（沖減應收）'
                        : '收入'
                      : e.payableOpen
                        ? '支出（應付未付）'
                        : e.isPayable
                          ? '支出（應付已付）'
                          : '支出'}
                  </td>
                  <td>{e.category || '—'}</td>
                  <td>{e.note || '—'}</td>
                  <td className="right">{money(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="sum">
          <span>Ledger 收入（含沖減應收）</span>
          <span>{money(data.ledgerIncome)}</span>
        </div>
        <div className="sum">
          <span>Ledger 其他收入（盈虧用）</span>
          <span>{money(data.ledgerOtherIncome)}</span>
        </div>
        <div className="sum">
          <span>Ledger 支出</span>
          <span>{money(data.ledgerExpense)}</span>
        </div>

        <h2>六、盈虧摘要</h2>
        <table>
          <tbody>
            <tr>
              <td>合約合計</td>
              <td className="right">{money(data.contractTotal)}</td>
            </tr>
            <tr>
              <td>應收已收</td>
              <td className="right">{money(data.receivableCollected)}</td>
            </tr>
            <tr>
              <td>應收尚欠</td>
              <td className="right">{money(data.receivableOutstanding)}</td>
            </tr>
            <tr>
              <td>項目支出</td>
              <td className="right">{money(data.ledgerExpense)}</td>
            </tr>
            <tr>
              <td>
                <strong>合約毛利估算（合約−支出）</strong>
              </td>
              <td className="right">
                <strong>{money(data.grossEstimate)}</strong>
              </td>
            </tr>
            <tr>
              <td>
                <strong>現金盈虧估算（max(已收, Ledger收入)−支出）</strong>
              </td>
              <td className="right">
                <strong>{money(data.cashProfit)}</strong>
              </td>
            </tr>
          </tbody>
        </table>

        <p className="note">
          本報告供項目盈虧檢視。正式會計入帳／正式收據仍以財務模組為準；支出需有 Ledger
          掛項目後才會進入盈虧計算。
        </p>

        {data.company?.footerText ? (
          <div className="footer">{data.company.footerText}</div>
        ) : (
          <div className="footer">deco sys · 項目財務報告</div>
        )}
      </article>
    </>
  )
}
