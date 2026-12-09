import Link from 'next/link'
import { requirePlatformAdmin } from '@/lib/modules/guard'
import {
  MODULE_CATALOG,
  ensureEntitlementRowsSeeded,
  listEntitlements,
  moduleLabel,
} from '@/lib/modules'
import { prisma } from '@/lib/prisma'
import { toHkDateInputValue } from '@/lib/hk-date-input'
import {
  applyEntitlementPreset,
  updateModuleEntitlement,
} from '@/app/actions/super-entitlements'
import { logoutPlatformAdmin } from '@/app/actions/super-access'

export const dynamic = 'force-dynamic'

function statusLabel(row: {
  enabled: boolean
  startsAt: Date | null
  endsAt: Date | null
}) {
  const now = Date.now()
  if (!row.enabled) return { text: '已關閉', tone: 'red' as const }
  if (row.startsAt && row.startsAt.getTime() > now) return { text: '未生效', tone: 'amber' as const }
  if (row.endsAt && row.endsAt.getTime() <= now) return { text: '已到期', tone: 'amber' as const }
  if (row.endsAt) return { text: '開通中（有限期）', tone: 'emerald' as const }
  return { text: '開通中', tone: 'emerald' as const }
}

export default async function SuperAdminPage() {
  const session = await requirePlatformAdmin()
  await ensureEntitlementRowsSeeded(null)

  const [rows, audits, company] = await Promise.all([
    listEntitlements(),
    prisma.moduleEntitlementAudit.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: { actor: { select: { name: true, email: true } } },
    }),
    prisma.companyProfile.findUnique({ where: { id: 'default' } }),
  ])

  async function saveAction(formData: FormData) {
    'use server'
    await updateModuleEntitlement(formData)
  }

  async function presetFinanceOnly() {
    'use server'
    await applyEntitlementPreset('finance-only')
  }
  async function presetFinanceOps() {
    'use server'
    await applyEntitlementPreset('finance-ops')
  }
  async function presetAll() {
    'use server'
    await applyEntitlementPreset('all')
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Super Admin
          </p>
          <h1 className="mt-1 text-xl font-semibold text-zinc-900">板塊開通控制</h1>
          <p className="mt-1 text-sm text-zinc-500">
            離線付費後於此開／關功能與使用限期。關閉不會刪除既有業務資料。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <form action={logoutPlatformAdmin}>
            <button
              type="submit"
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-semibold text-zinc-700"
            >
              登出 Super
            </button>
          </form>
          <Link
            href="/"
            className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-700"
          >
            返回系統
          </Link>
        </div>
      </div>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
        <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">實例</div>
        <div className="mt-2 font-medium text-zinc-900">
          {company?.companyName || '（未設定公司名稱）'}
        </div>
        <div className="mt-1 text-zinc-500">平台工作階段：{session.label}</div>
      </section>

      <section className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">快速組合</div>
        <div className="flex flex-wrap gap-2">
          <form action={presetFinanceOnly}>
            <button
              type="submit"
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-800"
            >
              僅基礎收支
            </button>
          </form>
          <form action={presetFinanceOps}>
            <button
              type="submit"
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-800"
            >
              基礎＋報價／項目
            </button>
          </form>
          <form action={presetAll}>
            <button
              type="submit"
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-800"
            >
              全開
            </button>
          </form>
        </div>
      </section>

      <section className="space-y-4">
        {MODULE_CATALOG.map((def) => {
          const row = rows.find((r) => r.moduleId === def.id)!
          const status = statusLabel(row)
          return (
            <form
              key={def.id}
              action={saveAction}
              className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm"
            >
              <input type="hidden" name="moduleId" value={def.id} />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-zinc-900">{def.label}</div>
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {def.id} · {def.description}
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    status.tone === 'emerald'
                      ? 'bg-emerald-50 text-emerald-800'
                      : status.tone === 'amber'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-red-50 text-red-700'
                  }`}
                >
                  {status.text}
                </span>
              </div>
              <label className="flex items-center gap-2 text-sm text-zinc-800">
                <input
                  type="checkbox"
                  name="enabled"
                  value="true"
                  defaultChecked={row.enabled}
                  className="h-4 w-4 rounded border-zinc-300"
                />
                啟用此板塊
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-500">開始日</label>
                  <input
                    type="date"
                    name="startsAt"
                    defaultValue={toHkDateInputValue(row.startsAt)}
                    className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-500">到期日</label>
                  <input
                    type="date"
                    name="endsAt"
                    defaultValue={toHkDateInputValue(row.endsAt)}
                    className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                  備註（合約／收據）
                </label>
                <input
                  name="note"
                  defaultValue={row.note || ''}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  placeholder="例如 合約 #2026-031"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white"
              >
                儲存 {def.label}
              </button>
            </form>
          )
        })}
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-zinc-900">變更紀錄</h2>
        <ul className="mt-3 divide-y divide-zinc-100 text-sm">
          {audits.length === 0 ? (
            <li className="py-2 text-zinc-500">尚無紀錄</li>
          ) : (
            audits.map((a) => (
              <li key={a.id} className="space-y-0.5 py-2">
                <div className="font-medium text-zinc-900">
                  {moduleLabel(a.moduleId)} · {a.action}
                </div>
                <div className="text-xs text-zinc-500">
                  {a.createdAt.toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })}
                  {a.actor ? ` · ${a.actor.name}` : ' · platform'}
                  {a.note ? ` · ${a.note}` : ''}
                </div>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  )
}
