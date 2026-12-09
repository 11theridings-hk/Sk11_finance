import { prisma } from './prisma'
import { ROLE_LABELS } from './roles'
import type { QuoteDocumentData } from './quote-document'

export async function loadQuoteDocument(quoteId: string): Promise<QuoteDocumentData | null> {
  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    include: {
      lines: { orderBy: { sortOrder: 'asc' } },
      installments: { orderBy: { sortOrder: 'asc' } },
      customer: true,
      owner: { select: { name: true, email: true, phoneDigits: true, role: true } },
      createdBy: { select: { name: true, email: true, phoneDigits: true, role: true } },
    },
  })
  if (!quote) return null

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  const ownerUser = quote.owner || quote.createdBy

  return {
    quote: {
      number: quote.number,
      title: quote.title,
      status: quote.status,
      notes: quote.notes,
      terms: quote.terms,
      paymentMethod: quote.paymentMethod,
      workDate: quote.workDate,
      location: quote.location,
      createdAt: quote.createdAt,
      validUntil: quote.validUntil,
    },
    lines: quote.lines.map((line) => ({
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      amount: line.amount,
    })),
    installments: quote.installments,
    customer: quote.customer,
    company,
    owner: ownerUser
      ? {
          name: ownerUser.name,
          email: ownerUser.email,
          phoneDigits: ownerUser.phoneDigits,
          roleLabel: ROLE_LABELS[ownerUser.role] || ownerUser.role,
        }
      : null,
  }
}
