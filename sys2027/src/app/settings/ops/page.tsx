import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { ROLE_LABELS } from '@/lib/roles'

export const dynamic = 'force-dynamic'

function fmtHk(d: Date) {
  return d.toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })
}

export default async function SettingsOpsPage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewOpsReview')) redirect('/settings')

  const [logs, reports] = await Promise.all([
    prisma.opsInteractionLog.findMany({
      orderBy: { occurredAt: 'desc' },
      take: 80,
      include: { actor: { select: { name: true, role: true } } },
    }),
    prisma.opsReviewReport.findMany({
      orderBy: { generatedAt: 'desc' },
      take: 8,
    }),
  ])

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-base font-semibold text-zinc-900">運作日誌</h2>
        <p className="mt-1 text-sm text-zinc-500">
          記錄用戶與系統的接觸敘述（非私人記事）。每週 cron{' '}
          <code className="rounded bg-zinc-100 px-1 text-xs">POST /api/cron/ops-review</code>{' '}
          會聚合產出檢討報告（有 OpenAI key 時附 AI 建議）。
        </p>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-zinc-800">週檢討報告</h3>
        {reports.length === 0 ? (
          <p className="text-sm text-zinc-400">尚未產出報告。部署後由 cron 每週執行，或手動呼叫 ops-review。</p>
        ) : (
          <ul className="space-y-4">
            {reports.map((r) => (
              <li
                key={r.id}
                className="rounded-xl border border-zinc-200 bg-white p-4 text-sm shadow-sm"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-semibold text-zinc-900">
                    {r.periodStart.toLocaleDateString('zh-HK', { timeZone: 'Asia/Hong_Kong' })}
                    {' → '}
                    {r.periodEnd.toLocaleDateString('zh-HK', { timeZone: 'Asia/Hong_Kong' })}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {fmtHk(r.generatedAt)}
                    {r.model ? ` · ${r.model}` : ' · 僅統計'}
                  </div>
                </div>
                {r.reportMd ? (
                  <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 text-xs leading-5 text-zinc-800">
                    {r.reportMd}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-zinc-800">最近接觸（{logs.length}）</h3>
        {logs.length === 0 ? (
          <p className="text-sm text-zinc-400">尚無紀錄。WhatsApp 入站或 OCR 使用後會出現。</p>
        ) : (
          <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
            {logs.map((row) => (
              <li key={row.id} className="px-3 py-2.5 text-sm">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-[11px] text-zinc-400">{fmtHk(row.occurredAt)}</span>
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700">
                    {row.channel}
                  </span>
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700">
                    {row.outcome}
                  </span>
                  <span className="text-[11px] font-medium text-zinc-600">{row.kind}</span>
                  {row.intent ? (
                    <span className="text-[11px] text-zinc-500">intent={row.intent}</span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-zinc-800">{row.narrative}</p>
                {row.actor ? (
                  <p className="text-[11px] text-zinc-400">
                    {row.actor.name} · {ROLE_LABELS[row.actor.role] || row.actor.role}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
