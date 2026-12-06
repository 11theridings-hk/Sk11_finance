import { PrismaClient } from '@prisma/client'

const prismaClientSingleton = () => {
  return new PrismaClient()
}

type PrismaClientSingleton = ReturnType<typeof prismaClientSingleton>

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClientSingleton | undefined
}

export const prisma = globalForPrisma.prisma ?? prismaClientSingleton()

// Keep one client across HMR and any accidental module re-evaluation in production
// (extra PrismaClient instances exhaust DB connections and make login look flaky).
globalForPrisma.prisma = prisma

export default prisma
