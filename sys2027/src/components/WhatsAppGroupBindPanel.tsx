'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { saveWhatsAppDefaultGroupAction } from '@/app/actions/whatsapp'
import { updateProjectWhatsAppGroup } from '@/app/actions/projects'

export type ProjectGroupRow = {
  id: string
  code: string
  title: string
  whatsappGroupJid: string | null
}

export type RecentGroupJid = {
  jid: string
  lastSeenAt: string
  sampleText: string | null
}

export type InboundStats = {
  total: number
  groupCount: number
  dmCount: number
  lastAt: string | null
}

export default function WhatsAppGroupBindPanel({
  defaultGroupJid,
  projects,
  recentGroupJids = [],
  routedGroupJids = [],
  inboundStats,
}: {
  defaultGroupJid: string | null
  projects: ProjectGroupRow[]
  recentGroupJids?: RecentGroupJid[]
  routedGroupJids?: string[]
  inboundStats?: InboundStats
}) {
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const defaultNormalized = (defaultGroupJid || '').trim().toLowerCase()
  const defaultInRouting = Boolean(
    defaultNormalized && routedGroupJids.some((j) => j === defaultNormalized)
  )
  const needsSyncDefault = Boolean(defaultNormalized && !defaultInRouting)

  function run(label: string, fn: () => Promise<void>) {
    setError('')
    setMessage('')
    startTransition(async () => {
      try {
        await fn()
        setMessage(label)
      } catch (err) {
        setError(err instanceof Error ? err.message : '儲存失敗')
      }
    })
  }

  async function copyJid(jid: string) {
    try {
      await navigator.clipboard.writeText(jid)
      setMessage(`已複製 ${jid}`)
      setError('')
    } catch {
      setError('無法複製，請人手選取 JID')
    }
  }

  const lastInboundLabel = inboundStats?.lastAt
    ? new Date(inboundStats.lastAt).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })
    : null

  return (
    <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5">
      <div>
        <h2 className="text-sm font-semibold text-zinc-900">群組綁定</h2>
        <p className="mt-1 text-xs text-zinc-500">
          排程等項目營運提醒：有綁<strong>項目群</strong>→發去該群；否則發去<strong>大眾群</strong>（訊息會帶項目編號）。JID
          須以 <code className="rounded bg-zinc-100 px-1">@g.us</code> 結尾。儲存後會一併嘗試同步
          Gateway。
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          <strong>輸入框灰色字只係提示，唔係真實 JID。</strong>WhatsApp App／邀請連結亦唔會顯示{' '}
          <code className="rounded bg-zinc-100 px-1">…@g.us</code>
          。閘道管理台「載入群組清單」刻意不做——必須人手貼上完整 JID。
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          <strong>點解「最近入站」會空：</strong>閘道只轉發<strong>已寫入 routing</strong>
          嘅群。未綁定前，群訊息唔會打到本系統，所以呢個列表唔可以攞嚟首次發現 JID。
        </p>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-zinc-600">
          <li>確保已配對嘅 bot 號碼已加入目標群。</li>
          <li>
            用<strong>其他人嘅電話</strong>喺群入面發一句（用 bot 自己發唔會入站；agent 會忽略 fromMe）。
          </li>
          <li>
            喺跑 <strong>local-agent</strong> 嗰台睇 console／log，搵類似{' '}
            <code className="rounded bg-zinc-100 px-1">[wa] inbound group … chat=數字@g.us</code>
            ，複製完整 <code className="rounded bg-zinc-100 px-1">chat=</code> 後面嗰串。
          </li>
          <li>貼去下面欄位 → 儲存 →「同步 Routing」。之後該群再有人發言，「最近入站」先會出現核實。</li>
        </ol>
      </div>

      {inboundStats ? (
        <div className="rounded-xl border border-zinc-100 bg-zinc-50/80 px-3 py-2 text-[11px] text-zinc-600">
          入站診斷：共 {inboundStats.total} 筆
          {inboundStats.total > 0
            ? `（近窗群組 ${inboundStats.groupCount}／私訊 ${inboundStats.dmCount}${
                lastInboundLabel ? `；最近 ${lastInboundLabel}` : ''
              }）`
            : '（尚未收到任何 webhook——請先確認私訊「幫助」可通，再處理群組）'}
          {routedGroupJids.length > 0
            ? ` · 本地已啟用群組白名單 ${routedGroupJids.length} 個`
            : ' · 本地尚未有群組白名單（儲存 JID 後先會進 routing）'}
        </div>
      ) : null}

      {needsSyncDefault ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
          大眾群欄位已有 JID，但尚未進入本地群組白名單／routing。請按「儲存大眾群」（會同步
          Gateway），之後喺該群再發一句，刷新本頁「最近入站」先會有資料。
        </div>
      ) : null}

      <div className="rounded-xl border border-zinc-100 bg-zinc-50/80 p-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          最近入站群組（可複製 · 僅已 routing 嘅群）
        </h3>
        {recentGroupJids.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">
            {inboundStats && inboundStats.total === 0
              ? '尚未收到任何入站。請先用白名單電話私訊 bot「幫助」確認 webhook，再處理群組。'
              : inboundStats && inboundStats.groupCount === 0
                ? '有入站但未見群組。請先把完整 …@g.us 貼上儲存並同步 Routing，再喺該群發言後刷新。'
                : '尚未列出群組 JID。請確認已儲存並同步後再刷新。'}
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {recentGroupJids.map((g) => (
              <li
                key={g.jid}
                className="flex flex-col gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="break-all font-mono text-xs text-zinc-800">{g.jid}</div>
                  <div className="text-[11px] text-zinc-400">
                    {new Date(g.lastSeenAt).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })}
                    {g.sampleText ? ` · ${g.sampleText}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyJid(g.jid)}
                  className="shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700"
                >
                  複製
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        className="space-y-2 rounded-xl border border-zinc-100 bg-zinc-50/80 p-3"
        onSubmit={(e) => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          run('已儲存大眾群並嘗試同步 Gateway。', () => saveWhatsAppDefaultGroupAction(fd))
        }}
      >
        <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          大眾群組（公司預設）
        </label>
        <input
          name="whatsappDefaultGroupJid"
          defaultValue={defaultGroupJid || ''}
          placeholder="貼上真實群組 JID（須以 @g.us 結尾）"
          className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          儲存大眾群
        </button>
        <p className="text-[11px] text-zinc-500">
          亦可在{' '}
          <Link href="/settings/company" className="underline">
            設定 → 公司
          </Link>{' '}
          修改同一欄位。
        </p>
      </form>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          項目專屬群（進行中／暫停）
        </h3>
        {projects.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">目前沒有進行中項目。</p>
        ) : (
          <ul className="mt-2 divide-y divide-zinc-100">
            {projects.map((p) => (
              <li key={p.id} className="py-3">
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="text-sm font-medium text-zinc-900">
                    {p.code}{' '}
                    <span className="font-normal text-zinc-500">{p.title}</span>
                  </div>
                  <Link href={`/projects/${p.id}`} className="text-xs font-semibold underline">
                    開項目
                  </Link>
                </div>
                <form
                  className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const fd = new FormData(e.currentTarget)
                    run(`已儲存 ${p.code} 項目群。`, () =>
                      updateProjectWhatsAppGroup(p.id, fd)
                    )
                  }}
                >
                  <input
                    name="whatsappGroupJid"
                    defaultValue={p.whatsappGroupJid || ''}
                    placeholder="留空＝用大眾群；或貼上真實 …@g.us"
                    className="w-full flex-1 rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={pending}
                    className="shrink-0 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold text-zinc-800 disabled:opacity-50"
                  >
                    儲存
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>

      {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </section>
  )
}
