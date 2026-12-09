import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  const passwordHash = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD || 'changeme123', 10)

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

  await prisma.companyProfile.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      companyName: '示範工程有限公司',
      tagline: '室內裝修 · 拆建 · 維修',
      address: '香港九龍示範道 1 號',
      phone: '85221234567',
      email: 'hello@example.com',
      bankInfo: '銀行轉帳：示範銀行 123-456-789012\n抬頭：示範工程有限公司',
      defaultTerms: '1. 報價有效期 14 日。\n2. 開工後如有後加／減單，另行確認。\n3. 保固期以完工日起計 6 個月（耗材除外）。',
      footerText: '示範工程有限公司 · 謝謝惠顧',
    },
  })

  const customer = await prisma.customer.upsert({
    where: { id: '00000000-0000-4000-8000-000000000001' },
    update: {
      companyName: '示範客戶公司',
      title: '負責人',
      address: '香港示範區示範街 88 號',
    },
    create: {
      id: '00000000-0000-4000-8000-000000000001',
      name: '陳先生',
      companyName: '示範客戶公司',
      title: '負責人',
      phone: '85291110001',
      email: 'client@example.com',
      address: '香港示範區示範街 88 號',
    },
  })

  const existingQuote = await prisma.quote.findUnique({
    where: { number: 'Q-2027-0001' },
    include: { installments: true },
  })
  if (!existingQuote) {
    await prisma.quote.create({
      data: {
        number: 'Q-2027-0001',
        title: '示範報價：室內裝修',
        status: 'DRAFT',
        customerId: customer.id,
        createdById: admin.id,
        notes: 'seed 資料',
        terms:
          '1. 報價有效期 14 日。\n2. 開工後如有後加／減單，另行確認。',
        paymentMethod: '銀行轉帳：示範銀行 123-456-789012',
        lines: {
          create: [
            {
              sortOrder: 1,
              description: '泥水工程',
              quantity: 1,
              unitPrice: 8000,
              amount: 8000,
            },
            {
              sortOrder: 2,
              description: '油漆工程',
              quantity: 1,
              unitPrice: 4500,
              amount: 4500,
            },
          ],
        },
        installments: {
          create: [
            { sortOrder: 1, label: '訂金', percent: 40, amount: 5000 },
            { sortOrder: 2, label: '開工前', percent: 30, amount: 3750 },
            { sortOrder: 3, label: '完工／尾數', percent: 30, amount: 3750 },
          ],
        },
      },
    })
  } else if (existingQuote.installments.length === 0) {
    await prisma.quoteInstallment.createMany({
      data: [
        { quoteId: existingQuote.id, sortOrder: 1, label: '訂金', percent: 40, amount: 5000 },
        { quoteId: existingQuote.id, sortOrder: 2, label: '開工前', percent: 30, amount: 3750 },
        { quoteId: existingQuote.id, sortOrder: 3, label: '完工／尾數', percent: 30, amount: 3750 },
      ],
    })
  }

  await prisma.notificationRule.upsert({
    where: { id: '00000000-0000-4000-8000-000000000010' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000010',
      eventType: 'RECEIVABLE_DUE',
      name: '應收到期前 1 日',
      enabled: true,
      offsetDays: 1,
      priority: 'system',
      template: '【收款提醒】{{project}} {{label}} 尚欠 {{amount}}，到期 {{dueDate}}',
    },
  })

  console.log('Seed OK. Admin: admin@example.com / (SEED_ADMIN_PASSWORD or changeme123)')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
