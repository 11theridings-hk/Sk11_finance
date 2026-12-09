import {
  customerFields,
  formatDocDate,
  formatHkd,
  ownerFields,
  quoteTotal,
  splitTermsParagraphs,
  type QuoteDocumentData,
} from '@/lib/quote-document'

/** Self-contained print styles — hex only (html2canvas cannot parse lab()/oklch). */
const PRINT_CSS = `
#quote-print-shell {
  box-sizing: border-box;
  position: relative;
  margin: 0 auto;
  width: 210mm;
  min-width: 210mm;
  max-width: 210mm;
  padding: 12mm 12mm 14mm;
  background: #ffffff;
  color: #18181b;
  font-family: "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
  font-size: 12px;
  line-height: 1.45;
  overflow: visible;
}
#quote-print-shell *,
#quote-print-shell *::before,
#quote-print-shell *::after {
  box-sizing: border-box;
}
#quote-print-shell .qp-watermark {
  position: absolute;
  left: 50%;
  top: 42%;
  width: 200px;
  transform: translateX(-50%);
  opacity: 0.06;
  pointer-events: none;
  z-index: 0;
}
#quote-print-shell .qp-head,
#quote-print-shell .qp-meta,
#quote-print-shell .qp-parties,
#quote-print-shell .qp-table-wrap,
#quote-print-shell .qp-block,
#quote-print-shell .qp-footer {
  position: relative;
  z-index: 1;
}
#quote-print-shell .qp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid #e4e4e7;
  break-inside: avoid;
  page-break-inside: avoid;
}
#quote-print-shell .qp-brand {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}
#quote-print-shell .qp-logo {
  display: block;
  height: 56px;
  width: auto;
  max-width: 160px;
  object-fit: contain;
}
#quote-print-shell .qp-company-name {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #09090b;
}
#quote-print-shell .qp-tagline {
  margin-top: 2px;
  font-size: 11px;
  color: #71717a;
}
#quote-print-shell .qp-company-meta {
  margin-top: 6px;
  font-size: 10px;
  line-height: 1.5;
  color: #52525b;
}
#quote-print-shell .qp-doc-title {
  text-align: right;
  flex-shrink: 0;
}
#quote-print-shell .qp-doc-title strong {
  display: block;
  font-size: 20px;
  font-weight: 700;
}
#quote-print-shell .qp-doc-title span {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: #71717a;
}
#quote-print-shell .qp-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 14px;
  font-size: 12px;
  break-inside: avoid;
  page-break-inside: avoid;
}
#quote-print-shell .qp-label {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: #71717a;
}
#quote-print-shell .qp-value {
  margin-top: 2px;
  font-weight: 600;
  color: #18181b;
  word-break: break-word;
}
#quote-print-shell .qp-parties {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-top: 16px;
  break-inside: avoid;
  page-break-inside: avoid;
}
#quote-print-shell .qp-field {
  margin-top: 8px;
}
#quote-print-shell .qp-field:first-of-type {
  margin-top: 6px;
}
#quote-print-shell .qp-field-label {
  font-size: 9px;
  font-weight: 700;
  color: #a1a1aa;
}
#quote-print-shell .qp-field-value {
  margin-top: 1px;
  font-size: 12px;
  line-height: 1.45;
  color: #27272a;
  white-space: pre-wrap;
  word-break: break-word;
}
#quote-print-shell .qp-table-wrap {
  margin-top: 16px;
  border: 1px solid #e4e4e7;
  overflow: visible;
  break-inside: avoid;
  page-break-inside: avoid;
}
#quote-print-shell table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
#quote-print-shell .qp-lines thead th {
  background: #18181b;
  color: #ffffff;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.02em;
  padding: 8px 8px;
}
#quote-print-shell .qp-lines tbody td {
  padding: 8px;
  border-top: 1px solid #f4f4f5;
  font-size: 12px;
  vertical-align: top;
  word-break: break-word;
}
#quote-print-shell .qp-lines tbody tr {
  break-inside: avoid;
  page-break-inside: avoid;
}
#quote-print-shell .qp-total {
  border-top: 1px solid #e4e4e7;
  background: #fafafa;
  padding: 9px 10px;
  text-align: right;
  font-size: 12px;
  font-weight: 700;
}
#quote-print-shell .qp-block {
  margin-top: 14px;
}
#quote-print-shell .qp-keep {
  break-inside: avoid;
  page-break-inside: avoid;
}
#quote-print-shell .qp-notes-box {
  margin-top: 6px;
  padding: 10px 12px;
  background: #f4f4f5;
  border: 1px solid #e4e4e7;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.55;
  color: #27272a;
  white-space: pre-wrap;
  word-break: break-word;
}
#quote-print-shell .qp-notes-box.qp-notes-long {
  font-size: 11px;
  line-height: 1.5;
}
#quote-print-shell .qp-pay table th,
#quote-print-shell .qp-pay table td {
  padding: 6px 0;
  border-bottom: 1px solid #f4f4f5;
  font-size: 12px;
}
#quote-print-shell .qp-pay table th {
  font-size: 9px;
  font-weight: 600;
  color: #71717a;
  border-bottom: 1px solid #e4e4e7;
}
#quote-print-shell .qp-pay tbody tr {
  break-inside: avoid;
  page-break-inside: avoid;
}
#quote-print-shell .qp-terms-title {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: #71717a;
}
#quote-print-shell .qp-term-item {
  margin-top: 7px;
  font-size: 10px;
  line-height: 1.5;
  color: #52525b;
  white-space: pre-wrap;
  word-break: break-word;
  orphans: 3;
  widows: 3;
  break-inside: avoid;
  page-break-inside: avoid;
}
#quote-print-shell .qp-footer {
  margin-top: 22px;
  padding-top: 10px;
  border-top: 1px solid #e4e4e7;
  text-align: center;
  font-size: 10px;
  color: #71717a;
  break-inside: avoid;
  page-break-inside: avoid;
}
@media print {
  #quote-print-shell {
    width: 100%;
    min-width: 0;
    max-width: none;
    padding: 0;
    box-shadow: none;
  }
  #quote-print-shell .qp-watermark {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
`

function FieldList({ fields }: { fields: Array<{ label: string; value: string }> }) {
  return (
    <>
      {fields.map((field) => (
        <div key={field.label} className="qp-field">
          <div className="qp-field-label">{field.label}</div>
          <div className="qp-field-value">{field.value}</div>
        </div>
      ))}
    </>
  )
}

export default function QuotePrintDocument({ data }: { data: QuoteDocumentData }) {
  const total = quoteTotal(data.lines)
  const company = data.company
  const companyName =
    company?.companyName?.trim() || company?.footerText?.trim() || ''
  const termItems = data.quote.terms ? splitTermsParagraphs(data.quote.terms) : []

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <article id="quote-print-shell">
        {company?.watermarkDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="qp-watermark" src={company.watermarkDataUrl} alt="" />
        ) : null}

        <div className="qp-head">
          <div className="qp-brand">
            {company?.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="qp-logo" src={company.logoDataUrl} alt={companyName || 'logo'} />
            ) : null}
            <div>
              <div className="qp-company-name">{companyName || '報價單 Quotation'}</div>
              {company?.tagline ? <div className="qp-tagline">{company.tagline}</div> : null}
              <div className="qp-company-meta">
                {company?.address ? <div>{company.address}</div> : null}
                <div>{[company?.phone, company?.email].filter(Boolean).join(' · ')}</div>
                {company?.website ? <div>{company.website}</div> : null}
              </div>
            </div>
          </div>
          <div className="qp-doc-title">
            <strong>報價單</strong>
            <span>QUOTATION</span>
          </div>
        </div>

        <div className="qp-meta">
          <div>
            <div className="qp-label">編號 No.</div>
            <div className="qp-value">{data.quote.number}</div>
            <div className="qp-label" style={{ marginTop: 10 }}>
              日期 Date
            </div>
            <div className="qp-value">{formatDocDate(data.quote.createdAt)}</div>
          </div>
          <div>
            <div className="qp-label">項目名稱 Project</div>
            <div className="qp-value">{data.quote.title}</div>
          </div>
        </div>

        <div className="qp-parties">
          <div>
            <div className="qp-label">客戶資料 Customer</div>
            <FieldList fields={customerFields(data.customer)} />
          </div>
          <div>
            <div className="qp-label">負責人 Person-in-charge</div>
            <FieldList fields={ownerFields(data.owner, data.company)} />
          </div>
        </div>

        {data.quote.workDate || data.quote.location ? (
          <div className="qp-block qp-keep" style={{ marginTop: 12 }}>
            <div className="qp-label">施工日期／地點 Work date / Location</div>
            <div className="qp-value" style={{ marginTop: 4 }}>
              {[
                data.quote.workDate ? `施工 ${formatDocDate(data.quote.workDate)}` : null,
                data.quote.location ? `地點 ${data.quote.location}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        ) : null}

        <div className="qp-table-wrap">
          <table className="qp-lines">
            <thead>
              <tr>
                <th>項目／事項 Item / Description</th>
                <th>數量 Qty</th>
                <th>單價 Unit Price</th>
                <th style={{ textAlign: 'right' }}>小計 Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.lines.map((line, i) => (
                <tr key={i}>
                  <td>{line.description}</td>
                  <td>{line.quantity}</td>
                  <td>{formatHkd(line.unitPrice)}</td>
                  <td style={{ textAlign: 'right' }}>{formatHkd(line.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="qp-total">合計 Total {formatHkd(total)}</div>
        </div>

        {data.quote.notes ? (
          <div className="qp-block qp-keep">
            <div className="qp-label">備註／項目詳情 Remarks / Project Details</div>
            <div
              className={`qp-notes-box${data.quote.notes.length > 180 ? ' qp-notes-long' : ''}`}
            >
              {data.quote.notes}
            </div>
          </div>
        ) : null}

        {data.installments.length > 0 ? (
          <div className="qp-block qp-keep qp-pay">
            <div className="qp-label">付款期數 Payment Schedule</div>
            <table style={{ marginTop: 6 }}>
              <thead>
                <tr>
                  <th>期數 Stage</th>
                  <th>比例 %</th>
                  <th style={{ textAlign: 'right' }}>金額 Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.installments.map((item, i) => (
                  <tr key={i}>
                    <td>{item.label}</td>
                    <td>{item.percent}%</td>
                    <td style={{ textAlign: 'right' }}>{formatHkd(item.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {termItems.length > 0 ? (
          <div className="qp-block">
            <div className="qp-terms-title">條款及細則 Terms &amp; Conditions</div>
            {termItems.map((item, i) => (
              <div key={i} className="qp-term-item">
                {item}
              </div>
            ))}
          </div>
        ) : null}

        {data.quote.paymentMethod || company?.bankInfo ? (
          <div className="qp-block qp-keep">
            <div className="qp-label">付款方法 Payment Method</div>
            <div className="qp-field-value" style={{ marginTop: 6 }}>
              {data.quote.paymentMethod || company?.bankInfo}
            </div>
          </div>
        ) : null}

        {company?.footerText || companyName ? (
          <div className="qp-footer">{company?.footerText || companyName}</div>
        ) : null}
      </article>
    </>
  )
}
