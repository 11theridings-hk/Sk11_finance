import {
  changeOrderStatusLabel,
  changeOrderTypeLabel,
  formatCoDocDate,
  formatSignedHkd,
  type ChangeOrderDocumentData,
} from '@/lib/change-order-document'

/** Distinct from quote print — variation-order sheet, hex-only for html2canvas.
 * Always lock to A4 width so mobile portrait never collapses the header flex. */
const PRINT_CSS = `
#change-order-print-shell {
  box-sizing: border-box;
  margin: 0 auto;
  width: 210mm;
  min-width: 210mm;
  max-width: 210mm;
  padding: 0;
  background: #ffffff;
  color: #18181b;
  font-family: "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
  font-size: 12px;
  line-height: 1.45;
  border: 1px solid #d4d4d8;
  overflow: hidden;
}
#change-order-print-shell *,
#change-order-print-shell *::before,
#change-order-print-shell *::after {
  box-sizing: border-box;
}
#change-order-print-shell .co-shell {
  display: grid;
  grid-template-columns: 10px 1fr;
  min-height: 240mm;
}
#change-order-print-shell .co-rail {
  background: #3f3f46;
}
#change-order-print-shell .co-body {
  padding: 14mm 14mm 16mm 12mm;
}
#change-order-print-shell .co-top {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  padding-bottom: 12px;
  border-bottom: 2px solid #18181b;
  flex-wrap: nowrap;
}
#change-order-print-shell .co-brand {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  min-width: 0;
  flex: 1 1 auto;
}
#change-order-print-shell .co-logo {
  display: block;
  height: 44px;
  width: auto;
  max-width: 120px;
  object-fit: contain;
}
#change-order-print-shell .co-company {
  font-size: 15px;
  font-weight: 700;
  color: #09090b;
}
#change-order-print-shell .co-company-meta {
  margin-top: 4px;
  font-size: 10px;
  color: #52525b;
  line-height: 1.5;
}
#change-order-print-shell .co-doc-mark {
  text-align: right;
  flex: 0 0 auto;
  width: 150px;
  max-width: 38%;
}
#change-order-print-shell .co-doc-mark .co-kicker {
  display: inline-block;
  padding: 3px 8px;
  border: 1px solid #18181b;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
#change-order-print-shell .co-doc-mark h1 {
  margin: 8px 0 0;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
}
#change-order-print-shell .co-doc-mark .co-en {
  margin-top: 2px;
  font-size: 11px;
  color: #71717a;
  letter-spacing: 0.04em;
}
#change-order-print-shell .co-status {
  margin-top: 10px;
  display: inline-block;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 700;
  border: 1.5px dashed #a1a1aa;
  color: #3f3f46;
}
#change-order-print-shell .co-status.is-pending {
  border-color: #b45309;
  color: #92400e;
  background: #fffbeb;
}
#change-order-print-shell .co-status.is-confirmed {
  border-color: #047857;
  border-style: solid;
  color: #065f46;
  background: #ecfdf5;
}
#change-order-print-shell .co-status.is-void {
  border-color: #a1a1aa;
  color: #71717a;
  text-decoration: line-through;
}
#change-order-print-shell .co-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 18px;
  margin-top: 14px;
  padding: 10px 0 12px;
  border-bottom: 1px solid #e4e4e7;
}
#change-order-print-shell .co-meta dt {
  font-size: 10px;
  color: #71717a;
}
#change-order-print-shell .co-meta dd {
  margin: 2px 0 0;
  font-size: 12px;
  font-weight: 600;
  color: #18181b;
}
#change-order-print-shell .co-parties {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-top: 14px;
}
#change-order-print-shell .co-party-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #71717a;
  text-transform: uppercase;
}
#change-order-print-shell .co-party-value {
  margin-top: 4px;
  font-size: 13px;
  font-weight: 600;
}
#change-order-print-shell .co-party-sub {
  margin-top: 2px;
  font-size: 11px;
  color: #52525b;
  line-height: 1.45;
}
#change-order-print-shell .co-title-block {
  margin-top: 16px;
  padding: 10px 12px;
  background: #f4f4f5;
  border-left: 3px solid #18181b;
}
#change-order-print-shell .co-title-block .co-type {
  font-size: 10px;
  font-weight: 700;
  color: #52525b;
}
#change-order-print-shell .co-title-block h2 {
  margin: 2px 0 0;
  font-size: 16px;
  font-weight: 700;
}
#change-order-print-shell .co-title-block p {
  margin: 6px 0 0;
  white-space: pre-wrap;
  font-size: 12px;
  color: #3f3f46;
}
#change-order-print-shell .co-notice {
  margin-top: 12px;
  padding: 8px 10px;
  border: 1px solid #fcd34d;
  background: #fffbeb;
  font-size: 11px;
  color: #92400e;
}
#change-order-print-shell table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 16px;
}
#change-order-print-shell thead th {
  text-align: left;
  padding: 8px 6px;
  border-bottom: 2px solid #18181b;
  font-size: 10px;
  letter-spacing: 0.04em;
  color: #52525b;
}
#change-order-print-shell tbody td {
  padding: 9px 6px;
  border-bottom: 1px solid #e4e4e7;
  vertical-align: top;
}
#change-order-print-shell td.amt {
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
}
#change-order-print-shell .co-total {
  margin-top: 0;
  display: flex;
  justify-content: flex-end;
  gap: 18px;
  align-items: baseline;
  padding: 12px 6px;
  border-bottom: 2px solid #18181b;
  font-size: 13px;
}
#change-order-print-shell .co-total strong {
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
#change-order-print-shell .co-terms,
#change-order-print-shell .co-remarks {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px solid #e4e4e7;
}
#change-order-print-shell .co-terms-title {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #71717a;
  text-transform: uppercase;
}
#change-order-print-shell .co-terms-body {
  margin-top: 6px;
  white-space: pre-wrap;
  font-size: 11px;
  line-height: 1.55;
  color: #3f3f46;
}
#change-order-print-shell .co-sign {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 28px;
  margin-top: 28px;
  page-break-inside: avoid;
}
#change-order-print-shell .co-sign-box {
  min-height: 88px;
}
#change-order-print-shell .co-sign-box .lbl {
  font-size: 10px;
  font-weight: 700;
  color: #71717a;
  letter-spacing: 0.05em;
}
#change-order-print-shell .co-sign-line {
  margin-top: 48px;
  border-top: 1px solid #a1a1aa;
  padding-top: 6px;
  font-size: 11px;
  color: #52525b;
}
#change-order-print-shell .co-footer {
  margin-top: 22px;
  padding-top: 10px;
  border-top: 1px solid #e4e4e7;
  font-size: 10px;
  color: #71717a;
  text-align: center;
}
@media print {
  #change-order-print-shell {
    width: 100%;
    min-width: 0;
    max-width: none;
    border: none;
  }
  #change-order-print-shell .co-status.is-pending,
  #change-order-print-shell .co-notice,
  #change-order-print-shell .co-rail,
  #change-order-print-shell .co-title-block {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
`

export default function ChangeOrderPrintDocument({ data }: { data: ChangeOrderDocumentData }) {
  const company = data.company
  const companyName = company?.companyName?.trim() || company?.footerText?.trim() || '本公司'
  const status = data.changeOrder.status
  const statusClass =
    status === 'PENDING' ? 'is-pending' : status === 'CONFIRMED' ? 'is-confirmed' : 'is-void'

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <article id="change-order-print-shell">
        <div className="co-shell">
          <div className="co-rail" aria-hidden />
          <div className="co-body">
            <div className="co-top">
              <div className="co-brand">
                {company?.logoDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="co-logo" src={company.logoDataUrl} alt="" />
                ) : null}
                <div>
                  <div className="co-company">{companyName}</div>
                  <div className="co-company-meta">
                    {[company?.address, company?.phone, company?.email].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </div>
              <div className="co-doc-mark">
                <span className="co-kicker">工程變更</span>
                <h1>後加／減單</h1>
                <div className="co-en">CHANGE / VARIATION ORDER</div>
                <div className={`co-status ${statusClass}`}>
                  {changeOrderStatusLabel(status)}
                  {status === 'PENDING' ? ' · 供客戶確認' : ''}
                </div>
              </div>
            </div>

            <dl className="co-meta">
              <div>
                <dt>文件編號 Document No.</dt>
                <dd>{data.changeOrder.number}</dd>
              </div>
              <div>
                <dt>日期 Date</dt>
                <dd>{formatCoDocDate(data.changeOrder.createdAt)}</dd>
              </div>
              <div>
                <dt>項目 Project</dt>
                <dd>
                  {data.project.code} · {data.project.title}
                </dd>
              </div>
              <div>
                <dt>類型 Type</dt>
                <dd>{changeOrderTypeLabel(data.changeOrder.type)}</dd>
              </div>
              {data.orderNumber ? (
                <div>
                  <dt>正式訂單 Order</dt>
                  <dd>{data.orderNumber}</dd>
                </div>
              ) : null}
              {data.quoteNumber ? (
                <div>
                  <dt>來源報價 Quote</dt>
                  <dd>{data.quoteNumber}</dd>
                </div>
              ) : null}
            </dl>

            <div className="co-parties">
              <div>
                <div className="co-party-label">客戶 Customer</div>
                <div className="co-party-value">
                  {data.customer?.companyName || data.customer?.name || '—'}
                </div>
                <div className="co-party-sub">
                  {[
                    data.customer?.companyName ? data.customer.name : null,
                    data.customer?.phone,
                    data.customer?.email,
                    data.customer?.address,
                  ]
                    .filter(Boolean)
                    .join('\n')}
                </div>
              </div>
              <div>
                <div className="co-party-label">發出 Prepared by</div>
                <div className="co-party-value">{data.createdBy?.name || '—'}</div>
                <div className="co-party-sub">
                  {[data.createdBy?.phoneDigits, data.createdBy?.email].filter(Boolean).join(' · ')}
                </div>
              </div>
            </div>

            <div className="co-title-block">
              <div className="co-type">{changeOrderTypeLabel(data.changeOrder.type)}</div>
              <h2>{data.changeOrder.title}</h2>
              {data.changeOrder.description ? <p>{data.changeOrder.description}</p> : null}
            </div>

            {status === 'PENDING' ? (
              <div className="co-notice">
                本文件為工程變更確認書。客戶簽署／確認前，金額尚未計入正式應收；確認後系統才更新應收帳。
              </div>
            ) : status === 'CONFIRMED' ? (
              <div className="co-notice" style={{ borderColor: '#6ee7b7', background: '#ecfdf5', color: '#065f46' }}>
                已於 {formatCoDocDate(data.changeOrder.confirmedAt)} 確認，金額已反映於項目應收。
              </div>
            ) : (
              <div className="co-notice" style={{ borderColor: '#d4d4d8', background: '#f4f4f5', color: '#52525b' }}>
                此後加單已作廢，僅供存檔參考。
              </div>
            )}

            <table>
              <thead>
                <tr>
                  <th style={{ width: '10%' }}>#</th>
                  <th>變更說明 Description</th>
                  <th style={{ width: '28%', textAlign: 'right' }}>金額增減 Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map((line, index) => (
                  <tr key={`${line.description}-${index}`}>
                    <td>{index + 1}</td>
                    <td>{line.description}</td>
                    <td className="amt">{formatSignedHkd(line.amountDelta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="co-total">
              <span>淨變動 Net change</span>
              <strong>{formatSignedHkd(data.changeOrder.amountDelta)}</strong>
            </div>

            {data.changeOrder.terms ? (
              <div className="co-terms">
                <div className="co-terms-title">變更條款 Terms of variation</div>
                <div className="co-terms-body">{data.changeOrder.terms}</div>
              </div>
            ) : null}

            {data.changeOrder.remarks ? (
              <div className="co-remarks">
                <div className="co-terms-title">備註 Remarks</div>
                <div className="co-terms-body">{data.changeOrder.remarks}</div>
              </div>
            ) : null}

            <div className="co-sign">
              <div className="co-sign-box">
                <div className="lbl">客戶確認 Customer acknowledgement</div>
                <div className="co-sign-line">簽署／公司蓋章 Signature / Chop · 日期 Date</div>
              </div>
              <div className="co-sign-box">
                <div className="lbl">本公司 Company</div>
                <div className="co-sign-line">簽署 Signature · 日期 Date</div>
              </div>
            </div>

            <div className="co-footer">
              {company?.footerText?.trim() ||
                `${companyName} · 後加／減單 ${data.changeOrder.number} · ${data.project.code}`}
            </div>
          </div>
        </div>
      </article>
    </>
  )
}
