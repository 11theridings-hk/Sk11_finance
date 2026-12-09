import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getPlatformSession, isPlatformTokenConfigured } from '@/lib/platform-auth'
import { loginPlatformAdmin } from '@/app/actions/super-access'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function SuperLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const params = await searchParams
  const existing = await getPlatformSession()
  if (existing) redirect('/super')

  const configured = isPlatformTokenConfigured()

  return (
    <div className="mx-auto max-w-md space-y-6 pt-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Super Admin
        </p>
        <h1 className="mt-1 text-xl font-semibold text-zinc-900">獨立登入</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          此入口與公司員工帳號分開。請輸入 Railway 環境變數
          <code className="mx-1 rounded bg-zinc-100 px-1.5 py-0.5 text-xs">
            PLATFORM_ADMIN_TOKEN
          </code>
          的值（至少 8 字元）。
        </p>
      </div>

      {!configured ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          伺服器尚未讀到 <code className="rounded bg-amber-100 px-1">PLATFORM_ADMIN_TOKEN</code>
          。請確認加在 <strong>Web</strong> 服務 Variables，長度 ≥ 8，然後 Redeploy。完成後請強制重新整理本頁。
        </div>
      ) : (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          已偵測到 PLATFORM_ADMIN_TOKEN，可輸入後登入。
        </div>
      )}

      {params.error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {params.error}
        </div>
      ) : null}

      <form
        action={loginPlatformAdmin}
        className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
      >
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Super Admin Token
          </label>
          <input
            type="password"
            name="token"
            autoComplete="current-password"
            className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm outline-none focus:border-zinc-900"
            placeholder="輸入環境變數中的 token"
            required
            minLength={8}
          />
        </div>
        <button
          type="submit"
          className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white active:bg-zinc-800"
        >
          進入板塊管理
        </button>
      </form>

      <p className="text-center text-xs text-zinc-500">
        <Link href="/login" className="font-medium text-zinc-800 underline-offset-2 hover:underline">
          返回公司系統登入
        </Link>
      </p>
    </div>
  )
}
