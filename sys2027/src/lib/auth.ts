import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'
import bcrypt from 'bcryptjs'
import { prisma } from './prisma'
import type { UserRole } from '@prisma/client'

const COOKIE = 'sys2027_session'
const SESSION_DAYS = 14

export type SessionUser = {
  userId: string
  email: string
  name: string
  role: UserRole
  /** Refreshed from DB on getSession so admin toggles apply without re-login. */
  canCreateLedgerEntries: boolean
  /** Platform Super Admin — module entitlements; refreshed from DB. */
  isPlatformAdmin: boolean
}

function secretKey() {
  const secret = process.env.AUTH_SECRET
  if (!secret || secret.length < 16) {
    throw new Error('AUTH_SECRET must be set (min 16 chars)')
  }
  return new TextEncoder().encode(secret)
}

function normalizeRole(rawRole: string): UserRole {
  if (rawRole === 'STAFF') return 'UPDATER'
  if (rawRole === 'ADMIN' || rawRole === 'FINANCE' || rawRole === 'QUOTER' || rawRole === 'UPDATER') {
    return rawRole
  }
  return 'UPDATER'
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10)
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash)
}

export async function createSession(user: SessionUser) {
  const token = await new SignJWT({
    userId: user.userId,
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secretKey())

  const jar = await cookies()
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  })
}

export async function clearSession() {
  const jar = await cookies()
  jar.delete(COOKIE)
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secretKey())
    if (
      typeof payload.userId !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.name !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      return null
    }

    let canCreateLedgerEntries = true
    let isPlatformAdmin = false
    let email = payload.email
    let name = payload.name
    let role = normalizeRole(payload.role)

    try {
      const row = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: {
          email: true,
          name: true,
          role: true,
          canCreateLedgerEntries: true,
          isPlatformAdmin: true,
        },
      })
      if (!row) return null
      email = row.email
      name = row.name
      role = row.role
      canCreateLedgerEntries = row.canCreateLedgerEntries
      isPlatformAdmin = Boolean(row.isPlatformAdmin)
    } catch {
      // Columns may be missing before migration; default allow ledger / not platform admin.
      canCreateLedgerEntries = true
      isPlatformAdmin = false
    }

    return {
      userId: payload.userId,
      email,
      name,
      role,
      canCreateLedgerEntries,
      isPlatformAdmin,
    }
  } catch {
    return null
  }
}

export async function requireSession() {
  const session = await getSession()
  if (!session) throw new Error('UNAUTHORIZED')
  return session
}

export async function loginWithPassword(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } })
  if (!user) return { ok: false as const, error: '帳號或密碼不正確' }
  const valid = await verifyPassword(password, user.passwordHash)
  if (!valid) return { ok: false as const, error: '帳號或密碼不正確' }
  await createSession({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    canCreateLedgerEntries: user.canCreateLedgerEntries ?? true,
    isPlatformAdmin: Boolean(
      (user as { isPlatformAdmin?: boolean }).isPlatformAdmin
    ),
  })
  return { ok: true as const }
}
