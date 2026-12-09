import type { CustomerReconciliation } from '@/lib/customer-reconciliation'
import { formatHkd } from '@/lib/money'

export default function CustomerReconciliationDocument({
  data,
  company,
  issuedAtLabel,
}: {
  data: CustomerReconciliation
  company: {
    companyName: string
    address: string | null
    phone: string | null
    email: string | null
  } | null
  issuedAtLabel: string
}) {
  return (
    <div
      id="customer-reconciliation-shell"
      className="mx-auto max-w-[800px] bg-white p-8 text-zinc-900 print:max-w-none print:p-0"
    >
      <style>{`
        @media print { .no-print { display: none !important; } }
        #customer-reconciliation-shell table { width: 100%; border-collapse: collapse; font-size: 11px; }
        #customer-reconciliation-shell th, #customer-reconciliation-shell td {
          border-bottom: 1px solid #e4e4e7; padding: 5px 4px; text-align: left; vertical-align: top;
        }
        #customer-reconciliation-shell th.right, #customer-reconciliation-shell td.right { text-align: right; }
        #customer-reconciliation-shell h1 { font-size: 18px; font-weight: 700; margin: 0; }
        #customer-reconciliation-shell h2 { font-size: 12px; font-weight: 700; margin: 18px 0 8px; }
        #customer-reconciliation-shell .muted { color: #71717a; font-size: 11px; }
        #customer-reconciliation-shell .sum {
          display: flex; justify-content: space-between; font-size: 12px; padding: 3px 0;
        }
      `}</style>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            歷史對帳清單 Account Reconciliation
          </div>
          <h1 className="mt-1">{data.title}</h1>
          <p className="muted mt-1">{data.subtitle}</p>
          <p className="muted mt-1">
            期間 Period：{data.fromLabel} — {data.toLabel}
          </p>
        </div>
        <div className="text-right text-xs text-zinc-600">
          {company?.companyName ? (
            <div className="font-semibold text-zinc-900">{company.companyName}</div>
          ) : null}
          {company?.address ? <div>{company.address}</div> : null}
          {[company?.phone, company?.email].filter(Boolean).join(' · ')}
          <div className="mt-2">發出：{issuedAtLabel}</div>
        </div>
      </div>

      {data.scope === 'company' && data.contacts.length > 0 ? (
        <>
          <h2>聯絡人</h2>
          <p className="muted">{data.contacts.map((c) => c.name).join('、')}</p>
        </>
      ) : null}

      <h2>期間摘要</h2>
      <div className="sum">
        <span>期初尚欠 Opening outstanding</span>
        <strong>{formatHkd(data.openingOutstanding)}</strong>
      </div>
      <div className="sum">
        <span>期間已收 Collected in period</span>
        <strong>{formatHkd(data.periodCollected)}</strong>
      </div>
      <div className="sum">
        <span>期末尚欠 Closing outstanding</span>
        <strong>{formatHkd(data.closingOutstanding)}</strong>
      </div>

      <h2>期間已收流水 Receipts</h2>
      {data.payments.length === 0 ? (
        <p className="muted">此期間沒有收款紀錄。</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>日期</th>
              <th>項目／期數</th>
              <th>方法</th>
              <th>備註／批次</th>
              <th className="right">金額</th>
            </tr>
          </thead>
          <tbody>
            {data.payments.map((p) => (
              <tr key={p.id}>
                <td>{p.paidAtLabel}</td>
                <td>
                  {p.projectCode} · {p.receivableLabel}
                  <div className="muted">{p.projectTitle}</div>
                </td>
                <td>{p.method || '—'}</td>
                <td>
                  {p.note || '—'}
                  {p.batchId ? (
                    <div className="muted">整筆分拆 {p.batchId.slice(0, 8)}</div>
                  ) : null}
                </td>
                <td className="right">{formatHkd(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>現況尚欠明細 Current outstanding</h2>
      {data.openInstallments.length === 0 ? (
        <p className="muted">目前沒有尚欠期數。</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>項目／期數</th>
              <th>應付日</th>
              <th className="right">應收</th>
              <th className="right">已收</th>
              <th className="right">尚欠</th>
            </tr>
          </thead>
          <tbody>
            {data.openInstallments.map((i) => (
              <tr key={i.id}>
                <td>
                  {i.projectCode} · {i.label}
                  <div className="muted">{i.projectTitle}</div>
                </td>
                <td>{i.dueDateLabel}</td>
                <td className="right">{formatHkd(i.amount)}</td>
                <td className="right">{formatHkd(i.paidAmount)}</td>
                <td className="right">{formatHkd(i.remaining)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
