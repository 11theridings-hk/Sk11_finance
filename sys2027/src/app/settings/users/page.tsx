import { redirect } from 'next/navigation'
import { UserRole } from '@prisma/client'
import { getSession } from '@/lib/auth'
import { ROLE_LABELS, can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import {
  createUser,
  resetUserPassword,
  saveRoleFeatureFlags,
  updateUserProfile,
} from '@/app/actions/users'
import DeleteUserButton from '@/components/DeleteUserButton'

export const dynamic = 'force-dynamic'

const ROLES: UserRole[] = ['ADMIN', 'FINANCE', 'QUOTER', 'UPDATER']

export default async function UsersSettingsPage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageUsers')) redirect('/')

  const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } })
  const company = await prisma.companyProfile.upsert({
    where: { id: 'default' },
    update: {},
    create: { id: 'default', companyName: '' },
  })
  const waTargets = await prisma.whatsAppTarget.findMany({
    where: { kind: 'USER', userId: { not: null } },
    select: { userId: true, address: true, enabled: true },
  })
  const waByUser = new Map(waTargets.map((t) => [t.userId!, t]))

  async function createAction(formData: FormData) {
    'use server'
    await createUser(formData)
  }

  async function saveRoleFlags(formData: FormData) {
    'use server'
    await saveRoleFeatureFlags(formData)
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-zinc-900">用戶與角色</h2>
        <p className="mt-1 text-sm text-zinc-500">
          填寫電話並勾選白名單後，會同步寫入 WhatsApp 本地白名單（有 Token 時再推 Gateway）。
        </p>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        <ul className="space-y-1.5">
          <li>
            <strong>管理員</strong>：全部權限
          </li>
          <li>
            <strong>財務員</strong>：除公司／用戶設定及 WhatsApp，其餘全部開放
          </li>
          <li>
            <strong>業務員</strong>：除公司／用戶設定、收款、財務、WhatsApp，其餘全部開放
          </li>
          <li>
            <strong>成員</strong>
            ：項目工作板塊檢視／更新；不可見報價、金額、後加單；新增工作行可由下方開關控制
          </li>
          <li>
            <strong>收支入帳</strong>
            ：與角色無關，預設全開；可於每位用戶勾選「可輸入帳目」。應收「登記收款」仍只限管理員／財務員
          </li>
        </ul>
      </div>

      <form action={saveRoleFlags} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-zinc-900">角色功能開關</h2>
        <p className="text-xs text-zinc-500">
          針對「成員」角色。管理員／財務員／業務員新增工作不受此開關限制。
        </p>
        <label className="flex items-start gap-2 text-sm text-zinc-700">
          <input
            type="checkbox"
            name="updaterCanCreateScheduleItems"
            defaultChecked={company.updaterCanCreateScheduleItems}
            className="mt-1"
          />
          <span>
            允許<strong>成員</strong>新增工作排程行（關閉後仍可檢視／編輯／完成既有工作）
          </span>
        </label>
        <button
          type="submit"
          className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white sm:w-auto"
        >
          儲存角色開關
        </button>
      </form>

      <form action={createAction} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-semibold">新增用戶</h2>
        <input
          name="name"
          required
          placeholder="姓名"
          className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
        />
        <input
          name="email"
          type="email"
          required
          placeholder="電郵"
          className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
        />
        <input
          name="password"
          type="password"
          required
          minLength={8}
          placeholder="密碼（最少 8 位）"
          className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
        />
        <input
          name="phoneDigits"
          placeholder="電話（852xxxxxxxx 或 8 位本地號碼）"
          inputMode="tel"
          className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
        />
        <select
          name="role"
          defaultValue="UPDATER"
          className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
        <label className="flex items-start gap-2 text-sm text-zinc-700">
          <input type="checkbox" name="waWhitelist" defaultChecked className="mt-1" />
          <span>有電話時加入 WhatsApp 白名單（系統通知／催收可傳至此號碼）</span>
        </label>
        <label className="flex items-start gap-2 text-sm text-zinc-700">
          <input type="checkbox" name="canCreateLedgerEntries" defaultChecked className="mt-1" />
          <span>可輸入帳目（Ledger 收支入帳）</span>
        </label>
        <button
          type="submit"
          className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white sm:w-auto"
        >
          建立用戶
        </button>
      </form>

      <ul className="space-y-3">
        {users.map((user) => {
          const wa = waByUser.get(user.id)
          const isSelf = user.id === session.userId
          return (
            <li key={user.id} className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-zinc-900">
                    {user.name}
                    {isSelf ? (
                      <span className="ml-2 text-xs font-normal text-zinc-400">（目前登入）</span>
                    ) : null}
                  </div>
                  <div className="text-sm text-zinc-500">{user.email}</div>
                  <div className="mt-1 text-xs text-zinc-500">
                    {user.phoneDigits ? `電話 ${user.phoneDigits}` : '未設電話'}
                    {wa?.enabled ? (
                      <span className="ml-2 text-emerald-700">· 已在 WhatsApp 白名單</span>
                    ) : user.phoneDigits ? (
                      <span className="ml-2 text-amber-700">· 未加入白名單</span>
                    ) : null}
                  </div>
                </div>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">
                  {ROLE_LABELS[user.role]}
                </span>
              </div>

              <form
                action={async (formData) => {
                  'use server'
                  await updateUserProfile(user.id, formData)
                }}
                className="mt-3 space-y-2"
              >
                <input
                  name="name"
                  defaultValue={user.name}
                  required
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  placeholder="姓名"
                />
                <input
                  name="phoneDigits"
                  defaultValue={user.phoneDigits || ''}
                  inputMode="tel"
                  placeholder="電話 852…"
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                />
                <select
                  name="role"
                  defaultValue={user.role}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
                <label className="flex items-start gap-2 text-sm text-zinc-700">
                  <input
                    type="checkbox"
                    name="waWhitelist"
                    defaultChecked={Boolean(wa?.enabled)}
                    className="mt-1"
                  />
                  <span>加入 WhatsApp 白名單</span>
                </label>
                <label className="flex items-start gap-2 text-sm text-zinc-700">
                  <input
                    type="checkbox"
                    name="canCreateLedgerEntries"
                    defaultChecked={user.canCreateLedgerEntries}
                    className="mt-1"
                  />
                  <span>可輸入帳目（Ledger 收支入帳）</span>
                </label>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white sm:w-auto"
                >
                  儲存資料
                </button>
              </form>

              <form
                action={async (formData) => {
                  'use server'
                  await resetUserPassword(user.id, formData)
                }}
                className="mt-2 flex flex-wrap items-center gap-2"
              >
                <input
                  name="password"
                  type="password"
                  minLength={8}
                  required
                  placeholder="新密碼"
                  className="min-w-0 flex-1 rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                />
                <button type="submit" className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold">
                  重設密碼
                </button>
              </form>

              {!isSelf ? <DeleteUserButton userId={user.id} userName={user.name} /> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
