import { prisma } from './prisma'

export async function nextQuoteNumber() {
  const year = new Date().getFullYear()
  const prefix = `Q-${year}-`
  const latest = await prisma.quote.findFirst({
    where: { number: { startsWith: prefix } },
    orderBy: { number: 'desc' },
    select: { number: true },
  })
  const seq = latest ? Number(latest.number.slice(prefix.length)) + 1 : 1
  return `${prefix}${String(seq).padStart(4, '0')}`
}

export async function nextOrderNumber() {
  const year = new Date().getFullYear()
  const prefix = `O-${year}-`
  const latest = await prisma.order.findFirst({
    where: { number: { startsWith: prefix } },
    orderBy: { number: 'desc' },
    select: { number: true },
  })
  const seq = latest ? Number(latest.number.slice(prefix.length)) + 1 : 1
  return `${prefix}${String(seq).padStart(4, '0')}`
}

export async function nextProjectCode() {
  const year = new Date().getFullYear()
  const prefix = `P-${year}-`
  const latest = await prisma.project.findFirst({
    where: { code: { startsWith: prefix } },
    orderBy: { code: 'desc' },
    select: { code: true },
  })
  const seq = latest ? Number(latest.code.slice(prefix.length)) + 1 : 1
  return `${prefix}${String(seq).padStart(4, '0')}`
}
