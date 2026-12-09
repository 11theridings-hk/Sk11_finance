import type { CustomerPaymentNoticeDocument } from '@/lib/customer-payment-notice'

const CSS = `
#customer-payment-notice-shell {
  width: 794px;
  max-width: 100%;
  margin: 0 auto;
  padding: 28px 32px 36px;
  background: #fff;
  color: #18181b;
  font-family: "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif;
  font-size: 12px;
  line-height: 1.45;
}
#customer-payment-notice-shell * { box-sizing: border-box; }
#customer-payment-notice-shell .pn-top {
  display: flex; justify-content: space-between; gap: 16px; align-items: flex-start;
}
#customer-payment-notice-shell .pn-brand { display: flex; gap: 10px; min-width: 0; flex: 1; }
#customer-payment-notice-shell .pn-logo { width: 52px; height: 52px; object-fit: contain; }
#customer-payment-notice-shell .pn-company { font-size: 15px; font-weight: 800; }
#customer-payment-notice-shell .pn-meta { margin-top: 3px; font-size: 10px; color: #52525b; line-height: 1.45; }
#customer-payment-notice-shell .pn-mark { text-align: right; width: 180px; flex-shrink: 0; }
#customer-payment-notice-shell .pn-mark .t { font-size: 16px; font-weight: 800; }
#customer-payment-notice-shell .pn-mark .s { margin-top: 4px; font-size: 10px; color: #52525b; }
#customer-payment-notice-shell h2 {
  margin: 18px 0 8px; font-size: 12px; font-weight: 800;
  border-bottom: 1px solid #e4e4e7; padding-bottom: 4px;
}
#customer-payment-notice-shell table { width: 100%; border-collapse: collapse; }
#customer-payment-notice-shell th, #customer-payment-notice-shell td {
  border-bottom: 1px solid #e4e4e7; padding: 6px 4px; text-align: left; vertical-align: top;
}
#customer-payment-notice-shell th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #71717a; }
#customer-payment-notice-shell .right { text-align: right; }
#customer-payment-notice-shell .sum {
  margin-top: 6px; text-align: right; font-weight: 700; font-size: 12px;
}
#customer-payment-notice-shell .box {
  margin-top: 12px; padding: 10px 12px; border: 1px solid #e4e4e7; border-radius: 8px;
  background: #fafafa;
}
#customer-payment-notice-shell .terms {
  margin-top: 14px; white-space: pre-wrap; font-size: 11px; color: #3f3f46; line-height: 1.5;
}
#customer-payment-notice-shell .footer {
  margin-top: 20px; padding-top: 10px; border-top: 1px solid #e4e4e7;
  font-size: 10px; color: #71717a;
}
@media print {
  #customer-payment-notice-shell { width: 100%; min-width: 0; max-width: none; border: none; padding: 0; }
}
`

export default function CustomerPaymentNoticeDocument({
  data,
}: {
  data: CustomerPaymentNoticeDocument
}) {
  const companyName = data.company?.companyName || 'deco sys'
  const payeeLabel =
    data.scope === 'company'
      ? data.title
      : data.contacts[0]?.companyName || data.contacts[0]?.name || data.title

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <article id="customer-payment-notice-shell">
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

        <div className="box">
          <div>
            <strong>
              {data.scope === 'company' ? '客戶公司 Company name：' : '客戶 Customer：'}
            </strong>
            {payeeLabel}
          </div>
          <div className="pn-meta" style={{ marginTop: 4 }}>
            {data.subtitle}
          </div>
          {data.scope === 'company' && data.contacts.length > 0 ? (
            <div style={{ marginTop: 6 }}>
              <strong>聯絡人 Contacts：</strong>
              {data.contacts.map((c) => c.name).join('、')}
            </div>
          ) : data.contacts[0] ? (
            <div style={{ marginTop: 4 }} className="pn-meta">
              {[data.contacts[0].title, data.contacts[0].phone, data.contacts[0].email]
                .filter(Boolean)
                .join(' · ')}
            </div>
          ) : null}
          <div style={{ marginTop: 8, fontWeight: 700 }}>
            尚欠合計 Outstanding total：{data.formatHkd(data.grandRemaining)}
          </div>
        </div>

        <h2>已到期未付 Overdue / Due &amp; Unpaid</h2>
        {data.overdue.length === 0 ? (
          <div className="pn-meta">本期沒有已到期未付款項。 No overdue balance.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th style={{ width: '42%' }}>項目／期數 Project · Instalment</th>
                <th style={{ width: '16%' }}>應付日 Due</th>
                <th className="right" style={{ width: '14%' }}>
                  應收
                </th>
                <th className="right" style={{ width: '14%' }}>
                  已付
                </th>
                <th className="right" style={{ width: '14%' }}>
                  尚欠
                </th>
              </tr>
            </thead>
            <tbody>
              {data.overdue.map((line) => (
                <tr key={line.id}>
                  <td>
                    <div>{line.lineLabel}</div>
                    <div className="pn-meta">{line.projectTitle}</div>
                  </td>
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
                <th style={{ width: '42%' }}>項目／期數 Project · Instalment</th>
                <th style={{ width: '16%' }}>應付日 Due</th>
                <th className="right" style={{ width: '14%' }}>
                  應收
                </th>
                <th className="right" style={{ width: '14%' }}>
                  已付
                </th>
                <th className="right" style={{ width: '14%' }}>
                  尚欠
                </th>
              </tr>
            </thead>
            <tbody>
              {data.upcoming.map((line) => (
                <tr key={line.id}>
                  <td>
                    <div>{line.lineLabel}</div>
                    <div className="pn-meta">{line.projectTitle}</div>
                  </td>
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

        <div className="box" style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 800 }}>
            請優先繳付已到期未付 Please settle overdue first：
            {data.formatHkd(data.overdueTotal)}
          </div>
          <div className="pn-meta" style={{ marginTop: 4 }}>
            全部尚欠 All outstanding：{data.formatHkd(data.grandRemaining)}
          </div>
          {data.company?.bankInfo ? (
            <div style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{data.company.bankInfo}</div>
          ) : null}
        </div>

        <div className="terms">{data.terms}</div>

        {data.company?.footerText ? (
          <div className="footer">{data.company.footerText}</div>
        ) : null}
      </article>
    </>
  )
}
