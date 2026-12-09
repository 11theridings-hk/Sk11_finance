import { NextResponse } from 'next/server'
import {
  getPlatformSession,
  isPlatformTokenConfigured,
} from '@/lib/platform-auth'

export const dynamic = 'force-dynamic'

/** Public-ish health for Super token login (does not reveal the token). */
export async function GET() {
  const session = await getPlatformSession()
  return NextResponse.json({
    ok: true,
    tokenConfigured: isPlatformTokenConfigured(),
    loggedIn: Boolean(session),
    loginUrl: '/super/login',
    panelUrl: '/super',
    hint: !isPlatformTokenConfigured()
      ? '在 Railway Web Variables 設定 PLATFORM_ADMIN_TOKEN（≥8 字元）後 Redeploy，再開 /super/login'
      : session
        ? '已登入 Super，可開 /super'
        : '請開啟 /super/login 輸入 token',
  })
}
