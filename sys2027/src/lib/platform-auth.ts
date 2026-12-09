import { createHash, timingSafeEqual } from 'crypto'
import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'

const COOKIE = 'sys2027_platform'
const SESSION_DAYS = 7

export type PlatformSession = {
  kind: 'platform'
  /** Label only — not a company user id */
  label: string
}

function authSecretKey() {
  const secret = process.env.AUTH_SECRET
  if (!secret || secret.length < 16) {
    throw new Error('AUTH_SECRET must be set (min 16 chars)')
  }
  return new TextEncoder().encode(secret)
}

/** Token from env: PLATFORM_ADMIN_TOKEN (preferred) or SUPER_ADMIN_PASSWORD. */
export function getPlatformAdminToken() {
  const raw =
    process.env.PLATFORM_ADMIN_TOKEN ||
    process.env.SUPER_ADMIN_PASSWORD ||
    ''
  return String(raw).trim()
}

export function isPlatformTokenConfigured() {
  return getPlatformAdminToken().length >= 8
}

function safeEqualString(a: string, b: string) {
  const ha = createHash('sha256').update(a, 'utf8').digest()
  const hb = createHash('sha256').update(b, 'utf8').digest()
  return timingSafeEqual(ha, hb)
}

export function verifyPlatformAdminToken(input: string) {
  const expected = getPlatformAdminToken()
  if (!expected || expected.length < 8) {
    return { ok: false as const, error: '伺服器尚未設定 PLATFORM_ADMIN_TOKEN（至少 8 字元）' }
  }
  const provided = String(input || '')
  if (!provided) {
    return { ok: false as const, error: '請輸入 Super Admin token' }
  }
  if (!safeEqualString(provided, expected)) {
    return { ok: false as const, error: 'token 不正確' }
  }
  return { ok: true as const }
}

export async function createPlatformSession(label = 'platform') {
  const token = await new SignJWT({ kind: 'platform', label })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(authSecretKey())

  const jar = await cookies()
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  })
}

export async function clearPlatformSession() {
  const jar = await cookies()
  jar.delete(COOKIE)
}

export async function getPlatformSession(): Promise<PlatformSession | null> {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, authSecretKey())
    if (payload.kind !== 'platform') return null
    const label = typeof payload.label === 'string' ? payload.label : 'platform'
    return { kind: 'platform', label }
  } catch {
    return null
  }
}
