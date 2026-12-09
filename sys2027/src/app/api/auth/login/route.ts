import { NextResponse } from 'next/server'
import { loginWithPassword } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const email = String(body?.email || '')
  const password = String(body?.password || '')
  if (!email || !password) {
    return NextResponse.json({ ok: false, error: '請輸入電郵與密碼' }, { status: 400 })
  }
  try {
    const result = await loginWithPassword(email, password)
    if (!result.ok) {
      const userCount = await prisma.user.count().catch(() => -1)
      const error =
        userCount === 0
          ? '尚未建立管理員。請等服務完成啟動（會自動建立），或於 Railway Shell 執行 npm run db:ensure-admin'
          : result.error
      return NextResponse.json({ ok: false, error }, { status: 401 })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'login_failed'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
