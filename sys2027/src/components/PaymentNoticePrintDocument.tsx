import type { PaymentNoticeDocument } from '@/lib/payment-notice'

const CSS = `
#payment-notice-print-shell {
  box-sizing: border-box;
  margin: 0 auto;
  width: 210mm;
  min-width: 210mm;
  max-width: 210mm;
  padding: 12mm 14mm;
  background: #ffffff;
  color: #18181b;
  font-family: "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
  font-size: 11.5px;
  line-height: 1.45;
  border: 1px solid #d4d4d8;
}
#payment-notice-print-shell * { box-sizing: border-box; }
#payment-notice-print-shell .pn-top {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
  border-bottom: 2px solid #18181b;
  padding-bottom: 10px;
}
#payment-notice-print-shell .pn-brand { display: flex; gap: 10px; min-width: 0; flex: 1; }
#payment-notice-print-shell .pn-logo {
  height: 42px; width: auto; max-width: 110px; object-fit: contain;
}
#payment-notice-print-shell .pn-company { font-size: 15px; font-weight: 800; }
#payment-notice-print-shell .pn-meta { margin-top: 3px; font-size: 10px; color: #52525b; line-height: 1.45; }
#payment-notice-print-shell .pn-mark { text-align: right; width: 160px; flex-shrink: 0; }
#payment-notice-print-shell .pn-mark .t {
  font-size: 14px; font-weight: 800; letter-spacing: 0.02em;
}
#payment-notice-print-shell .pn-mark .s { margin-top: 4px; font-size: 10px; color: #52525b; }
#payment-notice-print-shell h2 {
  margin: 14px 0 6px;
  font-size: 12px;
  font-weight: 800;
  border-bottom: 1px solid #e4e4e7;
  padding-bottom: 4px;
}
#payment-notice-print-shell table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 4px;
}
#payment-notice-print-shell th, #payment-notice-print-shell td {
  border-bottom: 1px solid #e4e4e7;
  padding: 6px 4px;
  text-align: left;
  vertical-align: top;
  font-size: 11px;
}
#payment-notice-print-shell th {
  font-size: 10px;
  color: #71717a;
  border-bottom: 2px solid #18181b;
}
#payment-notice-print-shell .right { text-align: right; }
#payment-notice-print-shell .sum {
  margin-top: 6px;
  text-align: right;
  font-weight: 800;
}
#payment-notice-print-shell .box {
  margin-top: 10px;
  border: 1px solid #e4e4e7;
  border-radius: 4px;
  padding: 8px 10px;
  background: #fafafa;
}
#payment-notice-print-shell .terms {
  margin-top: 12px;
  white-space: pre-wrap;
  font-size: 10.5px;
  line-height: 1.5;
}
#payment-notice-print-shell .footer {
  margin-top: 16px;
  padding-top: 8px;
  border-top: 1px solid #e4e4e7;
  font-size: 10px;
  color: #71717a;
}
@media print {
  #payment-notice-print-shell { width: 100%; min-width: 0; max-width: none; border: none; }
}
`

export default function PaymentNoticePrintDocument({
  data,
}: {
  data: PaymentNoticeDocument
}) {
  const companyName = data.company?.companyName || 'deco sys'
  const customerName =
    data.customer?.companyName || data.customer?.name || '—'

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <article id="payment-notice-print-shell">
        <div className="pn-top">
          <div className="pn-brand">
            {data.company?.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="pn-logo" src={data.company.logoDataUrl} alt="" />
            ) : null}
            <div>
              <div className="pn-company">{companyName}</div>
              <div className="pn-meta">
                {[data.company?.address, data.company?.phone, data.company?.email]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
          </div>
          <div className="pn-mark">
            <div className="t">付款通知</div>
            <div className="t" style={{ fontSize: 12 }}>
              Payment Notice
            </div>
            <div className="s">發出日期 Issue：{data.issuedAtLabel}</div>
            <div className="s">
              逾期款請於 Pay overdue by：{data.payByLabel}
              <br />（{data.workingDays} 個工作日 working days）
            </div>
          </div>
        </div>

        <div className="box" style={{ marginTop: 12 }}>
          <div>
            <strong>項目 Project：</strong>
            {data.project.code} · {data.project.title}
          </div>
          <div style={{ marginTop: 4 }}>
            <strong>客戶 Customer：</strong>
            {customerName}
          </div>
        </div>

        <h2>已到期未付 Overdue / Due &amp; Unpaid</h2>
        {data.overdue.length === 0 ? (
          <div className="pn-meta">本期沒有已到期未付款項。 No overdue balance.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th style={{ width: '38%' }}>期數 Instalment</th>
                <th style={{ width: '18%' }}>應付日 Due</th>
                <th className="right" style={{ width: '14%' }}>
                  應收 Amount
                </th>
                <th className="right" style={{ width: '14%' }}>
                  已付 Paid
                </th>
                <th className="right" style={{ width: '16%' }}>
                  尚欠 Balance
                </th>
              </tr>
            </thead>
            <tbody>
              {data.overdue.map((line) => (
                <tr key={line.id}>
                  <td>{line.label}</td>
                  <td>{line.dueDateLabel}</td>
                  <td className="right">{data.formatHkd(line.amount)}</td>
                  <td className="right">{data.formatHkd(line.paidAmount)}</td>
                  <td className="right">{data.formatHkd(line.remaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="sum">小計 Subtotal（逾期）：{data.formatHkd(data.overdueTotal)}</div>

        <h2>未到期應付餘數 Not Yet Due</h2>
        {data.upcoming.length === 0 ? (
          <div className="pn-meta">沒有未到期餘數。 No upcoming balance.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th style={{ width: '38%' }}>期數 Instalment</th>
                <th style={{ width: '18%' }}>應付日 Due</th>
                <th className="right" style={{ width: '14%' }}>
                  應收 Amount
                </th>
                <th className="right" style={{ width: '14%' }}>
                  已付 Paid
                </th>
                <th className="right" style={{ width: '16%' }}>
                  尚欠 Balance
                </th>
              </tr>
            </thead>
            <tbody>
              {data.upcoming.map((line) => (
                <tr key={line.id}>
                  <td>{line.label}</td>
                  <td>{line.dueDateLabel}</td>
                  <td className="right">{data.formatHkd(line.amount)}</td>
                  <td className="right">{data.formatHkd(line.paidAmount)}</td>
                  <td className="right">{data.formatHkd(line.remaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="sum">小計 Subtotal（未到期）：{data.formatHkd(data.upcomingTotal)}</div>
        <div className="sum" style={{ fontSize: 13, marginTop: 10 }}>
          未收合計 Outstanding total：{data.formatHkd(data.grandRemaining)}
        </div>

        {data.company?.bankInfo ? (
          <>
            <h2>付款方法 Payment method</h2>
            <div className="terms" style={{ marginTop: 0 }}>
              {data.company.bankInfo}
            </div>
          </>
        ) : null}

        <h2>條款細則 Terms</h2>
        <div className="terms">{data.terms}</div>

        {data.company?.footerText ? (
          <div className="footer">{data.company.footerText}</div>
        ) : (
          <div className="footer">deco sys · Payment Notice</div>
        )}
      </article>
    </>
  )
}
