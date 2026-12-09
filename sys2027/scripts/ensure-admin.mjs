/**
 * Production-safe bootstrap: ensure admin@example.com exists.
 * Uses SEED_ADMIN_PASSWORD (default changeme123) and always refreshes the hash
 * so a wrong first password can be fixed by setting the env and redeploying.
 */
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  const password = process.env.SEED_ADMIN_PASSWORD || 'changeme123'
  const passwordHash = await bcrypt.hash(password, 10)

  const admin = await prisma.user.upsert({
    where: { email: 'admin@example.com' },
    update: {
      passwordHash,
      role: 'ADMIN',
      name: '系統管理員',
    },
    create: {
      email: 'admin@example.com',
      name: '系統管理員',
      role: 'ADMIN',
      passwordHash,
      phoneDigits: '85290000000',
    },
  })

  console.log(`[ensure-admin] OK id=${admin.id} email=${admin.email}`)

  const token = String(
    process.env.PLATFORM_ADMIN_TOKEN || process.env.SUPER_ADMIN_PASSWORD || ''
  ).trim()
  if (!token) {
    console.log(
      '[ensure-admin] tip: set PLATFORM_ADMIN_TOKEN (≥8 chars) for /super/login'
    )
  } else if (token.length < 8) {
    console.log('[ensure-admin] warn: PLATFORM_ADMIN_TOKEN should be ≥8 chars')
  } else {
    console.log('[ensure-admin] PLATFORM_ADMIN_TOKEN configured for /super/login')
  }
}

main()
  .catch((err) => {
    console.error('[ensure-admin] failed', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
