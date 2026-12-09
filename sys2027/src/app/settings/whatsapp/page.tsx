import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import WhatsAppOpsPanel from '@/components/WhatsAppOpsPanel'
import WhatsAppGroupBindPanel from '@/components/WhatsAppGroupBindPanel'
import {
  extractInboundGroupJid,
  inboundChatType,
} from '@/lib/whatsapp/inbound-group-jid'

export const dynamic = 'force-dynamic'

function envSet(name: string) {
  return Boolean(process.env[name]?.trim())
}

export default async function WhatsAppSettingsPage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageWhatsApp')) redirect('/')

  const { isModulePageOpen } = await import('@/lib/modules/guard')
  if (!(await isModulePageOpen('whatsapp'))) {
    const { default: ModuleLockedPanel } = await import('@/components/ModuleLockedPanel')
    return (
      <ModuleLockedPanel
        moduleId="whatsapp"
        blurb="WhatsApp 閘道、群組綁定與指令已在系統內提供。開通後即可接駁與發送。"
      />
    )
  }

  const baseUrl = (process.env.WA_GATEWAY_BASE_URL || 'https://wa-bot-2424242.up.railway.app').replace(
    /\/$/,
    ''
  )
  const appBase = (process.env.APP_BASE_URL || 'https://sys2027.up.railway.app').replace(/\/$/, '')
  const inboundUrl = `${appBase}/api/whatsapp/inbound`
  const projectId = process.env.WA_PROJECT_ID?.trim() || 'deco1'

  const configured = {
    baseUrl,
    projectId: process.env.WA_PROJECT_ID?.trim() || '（未設定）',
    hasToken: envSet('WA_PROJECT_TOKEN'),
    hasWebhookSecret: envSet('WA_INBOUND_WEBHOOK_SECRET'),
    hasAppBase: envSet('APP_BASE_URL'),
  }

  const ready =
    configured.hasToken && configured.hasWebhookSecret && Boolean(process.env.WA_PROJECT_ID?.trim())

  let targets: Array<{
    id: string
    kind: string
    address: string
    label: string
    enabled: boolean
    userId: string | null
  }> = []
  let defaultGroupJid: string | null = null
  let projectGroups: Array<{
    id: string
    code: string
    title: string
    whatsappGroupJid: string | null
  }> = []
  let recentGroupJids: Array<{ jid: string; lastSeenAt: string; sampleText: string | null }> = []
  let routedGroupJids: string[] = []
  let inboundStats = {
    total: 0,
    groupCount: 0,
    dmCount: 0,
    lastAt: null as string | null,
  }
  let dbError = ''
  try {
    const [targetRows, company, projects, inboundRows, inboundTotal] = await Promise.all([
      prisma.whatsAppTarget.findMany({ orderBy: [{ kind: 'asc' }, { label: 'asc' }] }),
      prisma.companyProfile.findUnique({
        where: { id: 'default' },
        select: { whatsappDefaultGroupJid: true },
      }),
      prisma.project.findMany({
        where: { status: { in: ['ACTIVE', 'ON_HOLD'] } },
        orderBy: { updatedAt: 'desc' },
        take: 80,
        select: { id: true, code: true, title: true, whatsappGroupJid: true },
      }),
      prisma.inboundWhatsAppEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 120,
        select: { payload: true, createdAt: true },
      }),
      prisma.inboundWhatsAppEvent.count(),
    ])
    targets = targetRows
    defaultGroupJid = company?.whatsappDefaultGroupJid ?? null
    projectGroups = projects
    routedGroupJids = targetRows
      .filter((t) => t.kind === 'GROUP' && t.enabled)
      .map((t) => t.address.toLowerCase())

    inboundStats.total = inboundTotal
    if (inboundRows[0]) inboundStats.lastAt = inboundRows[0].createdAt.toISOString()

    const seen = new Map<string, { jid: string; lastSeenAt: string; sampleText: string | null }>()
    for (const row of inboundRows) {
      const chatType = inboundChatType(row.payload)
      if (chatType === 'group') inboundStats.groupCount += 1
      else if (chatType === 'dm') inboundStats.dmCount += 1

      const jid = extractInboundGroupJid(row.payload)
      if (!jid || seen.has(jid) || seen.size >= 12) continue
      const p = row.payload as { text?: string | null } | null
      seen.set(jid, {
        jid,
        lastSeenAt: row.createdAt.toISOString(),
        sampleText: p?.text ? String(p.text).slice(0, 40) : null,
      })
    }
    recentGroupJids = [...seen.values()]
  } catch (error) {
    dbError = error instanceof Error ? error.message : 'database_unavailable'
  }

  const fromUsers = targets.filter((t) => t.kind === 'USER' && t.userId)
  const manual = targets.filter((t) => !(t.kind === 'USER' && t.userId))

  const testPresets: Array<{ kind: 'group' | 'dm'; label: string; value: string }> = []
  const seenPreset = new Set<string>()
  function pushPreset(kind: 'group' | 'dm', label: string, value: string) {
    const v = value.trim()
    if (!v || seenPreset.has(`${kind}:${v}`)) return
    seenPreset.add(`${kind}:${v}`)
    testPresets.push({ kind, label, value: v })
  }
  if (defaultGroupJid) pushPreset('group', `大眾群 · ${defaultGroupJid}`, defaultGroupJid)
  for (const p of projectGroups) {
    if (p.whatsappGroupJid) {
      pushPreset('group', `${p.code} · ${p.whatsappGroupJid}`, p.whatsappGroupJid)
    }
  }
  for (const t of targets) {
    if (t.kind === 'GROUP' && t.enabled) {
      pushPreset('group', `${t.label || '群組'} · ${t.address}`, t.address)
    }
    if (t.kind === 'USER' && t.enabled) {
      pushPreset('dm', `${t.label || '用戶'} · ${t.address}`, t.address)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-zinc-900">WhatsApp Gateway</h2>
        <p className="mt-1 text-sm text-zinc-500">
          依 Whatappbot 接駁指引：本系統只經雲端閘道收發；用戶電話白名單在{' '}
          <Link href="/settings/users" className="font-medium text-zinc-800 underline">
            用戶與角色
          </Link>{' '}
          維護。
        </p>
      </div>

      <section
        className={`rounded-2xl border p-5 text-sm ${
          ready ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/70'
        }`}
      >
        <h2 className="font-semibold text-zinc-900">
          {ready ? '接駁密鑰：已齊' : '接駁密鑰：尚未齊（入站會回 503）'}
        </h2>
        <p className="mt-2 text-xs text-zinc-600">
          Gateway health 可公開查：{' '}
          <a
            href={`${baseUrl}/v1/health`}
            className="font-medium underline"
            target="_blank"
            rel="noreferrer"
          >
            {baseUrl}/v1/health
          </a>
          。管理台：{' '}
          <a
            href={`${baseUrl}/admin/`}
            className="font-medium underline"
            target="_blank"
            rel="noreferrer"
          >
            {baseUrl}/admin/
          </a>
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-xs text-zinc-700">
          <li>
            管理台建立／更新專案：
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>
                id：<code className="rounded bg-white/80 px-1">{projectId}</code>（同時係用戶「轉#
                {projectId}」代碼）
              </li>
              <li>name：例如 deco sys</li>
              <li>
                inboundWebhookUrl：
                <code className="break-all rounded bg-white/80 px-1">{inboundUrl}</code>
              </li>
            </ul>
          </li>
          <li>
            把一次顯示嘅 <code className="rounded bg-white/80 px-1">token</code> 同{' '}
            <code className="rounded bg-white/80 px-1">inboundWebhookSecret</code> 填入 Railway（唔好貼去
            chat／git）：
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>
                <code className="rounded bg-white/80 px-1">WA_GATEWAY_BASE_URL</code>={baseUrl}
              </li>
              <li>
                <code className="rounded bg-white/80 px-1">WA_PROJECT_ID</code>={projectId}
              </li>
              <li>
                <code className="rounded bg-white/80 px-1">WA_PROJECT_TOKEN</code>
              </li>
              <li>
                <code className="rounded bg-white/80 px-1">WA_INBOUND_WEBHOOK_SECRET</code>
              </li>
              <li>
                <code className="rounded bg-white/80 px-1">APP_BASE_URL</code>={appBase}
              </li>
            </ul>
          </li>
          <li>Redeploy 後返呢頁按「探測 Gateway」／「同步 Routing」</li>
          <li>
            用戶頁填電話（純數字如 8529…）並加入白名單 → 同步 Routing → WhatsApp 私訊「幫助」
            {ready ? '' : '（密鑰齊先會通）'}
          </li>
        </ol>
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm">
        <h2 className="font-semibold text-zinc-900">環境設定狀態</h2>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-zinc-500">WA_GATEWAY_BASE_URL</dt>
            <dd className="font-mono text-xs text-zinc-800">{configured.baseUrl}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">WA_PROJECT_ID</dt>
            <dd className="font-mono text-xs text-zinc-800">{configured.projectId}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">WA_PROJECT_TOKEN</dt>
            <dd>{configured.hasToken ? '已設定' : '未設定'}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">WA_INBOUND_WEBHOOK_SECRET</dt>
            <dd>{configured.hasWebhookSecret ? '已設定' : '未設定'}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">APP_BASE_URL</dt>
            <dd>{configured.hasAppBase ? appBase : '未設定（預設用 sys2027.up.railway.app）'}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-zinc-500">入站 Webhook URL（填管理台）</dt>
            <dd className="break-all font-mono text-xs text-zinc-800">{inboundUrl}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-zinc-500">
          白名單用戶可用自然語言指令（聯絡人、應收、催收、登記收款、項目日誌等）。寫入前會回摘要，回「確認」才執行；權限與網頁角色相同。多專案電話請先私訊「轉#
          {projectId}」。
        </p>
      </section>

      <WhatsAppGroupBindPanel
        defaultGroupJid={defaultGroupJid}
        projects={projectGroups}
        recentGroupJids={recentGroupJids}
        routedGroupJids={routedGroupJids}
        inboundStats={inboundStats}
      />

      <WhatsAppOpsPanel testPresets={testPresets} />

      <section className="rounded-2xl border border-zinc-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-zinc-900">來自用戶的白名單</h2>
        {dbError ? (
          <p className="mt-3 text-sm text-amber-800">資料庫尚未就緒：{dbError}</p>
        ) : fromUsers.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">
            尚無。到用戶頁填電話並勾選「加入 WhatsApp 白名單」。
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {fromUsers.map((t) => (
              <li key={t.id} className="flex justify-between gap-3 py-2">
                <span>
                  {t.label} · <span className="font-mono text-xs">{t.address}</span>
                </span>
                <span className="text-xs text-zinc-500">{t.enabled ? 'enabled' : 'disabled'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {manual.length > 0 ? (
        <section className="rounded-2xl border border-zinc-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-zinc-900">其他目標（群組／手動）</h2>
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {manual.map((t) => (
              <li key={t.id} className="flex justify-between gap-3 py-2">
                <span>
                  {t.label} · {t.kind} · <span className="font-mono text-xs">{t.address}</span>
                </span>
                <span className="text-xs text-zinc-500">{t.enabled ? 'enabled' : 'disabled'}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
