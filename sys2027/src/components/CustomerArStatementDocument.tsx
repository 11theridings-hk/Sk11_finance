import type { CustomerArStatement } from '@/lib/customer-ar'
import { formatHkd } from '@/lib/money'
import {
  projectCardHeadline,
  projectCardPartyLine,
  projectCardRefLine,
} from '@/lib/project-card'

export default function CustomerArStatementDocument({
  data,
  issuedAtLabel,
  company,
}: {
  data: CustomerArStatement
  issuedAtLabel: string
  company: {
    companyName: string
    address: string | null
    phone: string | null
    email: string | null
  } | null
}) {
  return (
    <div
      id="customer-ar-statement-shell"
      className="mx-auto max-w-[800px] bg-white p-8 text-zinc-900 print:max-w-none print:p-0"
    >
      <style>{`
        @media print {
          .no-print { display: none !important; }
        }
        #customer-ar-statement-shell table { width: 100%; border-collapse: collapse; font-size: 12px; }
        #customer-ar-statement-shell th, #customer-ar-statement-shell td {
          border-bottom: 1px solid #e4e4e7; padding: 6px 4px; text-align: left; vertical-align: top;
        }
        #customer-ar-statement-shell th.right, #customer-ar-statement-shell td.right { text-align: right; }
        #customer-ar-statement-shell h1 { font-size: 20px; font-weight: 700; margin: 0; }
        #customer-ar-statement-shell h2 { font-size: 13px; font-weight: 700; margin: 20px 0 8px; }
        #customer-ar-statement-shell .muted { color: #71717a; font-size: 12px; }
        #customer-ar-statement-shell .sum { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; }
        #customer-ar-statement-shell .sum strong { font-weight: 700; }
      `}</style>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {data.scope === 'company' ? '公司名稱對帳單' : '聯絡人對帳單'}
          </div>
          <h1 className="mt-1">{data.title}</h1>
          <p className="muted mt-1">{data.subtitle}</p>
        </div>
        <div className="text-right text-xs text-zinc-600">
          {company?.companyName ? <div className="font-semibold text-zinc-900">{company.companyName}</div> : null}
          {company?.address ? <div>{company.address}</div> : null}
          {[company?.phone, company?.email].filter(Boolean).join(' · ')}
          <div className="mt-2">發出：{issuedAtLabel}</div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-3 text-sm">
        <div>
          <div className="muted">應收合計</div>
          <div className="text-base font-semibold">{formatHkd(data.billed)}</div>
        </div>
        <div>
          <div className="muted">已收合計</div>
          <div className="text-base font-semibold">{formatHkd(data.collected)}</div>
        </div>
        <div>
          <div className="muted">尚欠合計</div>
          <div className="text-base font-semibold">{formatHkd(data.remaining)}</div>
        </div>
      </div>

      {data.scope === 'company' && data.contacts.length > 0 ? (
        <>
          <h2>聯絡人</h2>
          <table>
            <thead>
              <tr>
                <th>姓名</th>
                <th>職銜</th>
                <th>電話</th>
                <th>電郵</th>
              </tr>
            </thead>
            <tbody>
              {data.contacts.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{c.title || '—'}</td>
                  <td>{c.phone || '—'}</td>
                  <td>{c.email || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}

      <h2>項目應收明細</h2>
      {data.projects.length === 0 ? (
        <p className="muted">無應收紀錄</p>
      ) : (
        data.projects.map((p) => (
          <div key={p.projectId} className="mb-4">
            <div className="text-sm font-semibold">
              {projectCardHeadline(p.title, p.displayDate)}
            </div>
            <div className="muted mb-1">
              {[projectCardPartyLine(p.companyName, p.customerName), projectCardRefLine(p.code, p.ownerName)]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <div className="muted mb-1">
              應收 {formatHkd(p.billed)} · 已收 {formatHkd(p.collected)} · 尚欠{' '}
              {formatHkd(p.remaining)}
            </div>
            <table>
              <thead>
                <tr>
                  <th>期數</th>
                  <th>應付日</th>
                  <th>狀態</th>
                  <th className="right">應收</th>
                  <th className="right">已收</th>
                  <th className="right">尚欠</th>
                </tr>
              </thead>
              <tbody>
                {p.installments.map((i) => (
                  <tr key={i.id}>
                    <td>{i.label}</td>
                    <td>{i.dueDateLabel}</td>
                    <td>{i.status}</td>
                    <td className="right">{formatHkd(i.amount)}</td>
                    <td className="right">{formatHkd(i.paidAmount)}</td>
                    <td className="right">{formatHkd(i.remaining)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))
      )}

      <h2>合計</h2>
      <div className="sum">
        <span>應收</span>
        <strong>{formatHkd(data.billed)}</strong>
      </div>
      <div className="sum">
        <span>已收</span>
        <strong>{formatHkd(data.collected)}</strong>
      </div>
      <div className="sum">
        <span>尚欠</span>
        <strong>{formatHkd(data.remaining)}</strong>
      </div>
    </div>
  )
}
