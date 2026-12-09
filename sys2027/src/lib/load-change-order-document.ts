import { prisma } from './prisma'
import type { ChangeOrderDocumentData } from './change-order-document'

export async function loadChangeOrderDocument(
  projectId: string,
  changeOrderId: string
): Promise<ChangeOrderDocumentData | null> {
  const changeOrder = await prisma.changeOrder.findFirst({
    where: { id: changeOrderId, projectId },
    include: {
      lines: { orderBy: { sortOrder: 'asc' } },
      createdBy: { select: { name: true, email: true, phoneDigits: true } },
      project: {
        include: {
          customer: true,
          order: {
            select: {
              number: true,
              quote: { select: { number: true } },
            },
          },
        },
      },
    },
  })
  if (!changeOrder) return null

  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })

  return {
    changeOrder: {
      id: changeOrder.id,
      number: changeOrder.number,
      type: changeOrder.type,
      status: changeOrder.status,
      title: changeOrder.title,
      description: changeOrder.description,
      terms: changeOrder.terms,
      remarks: changeOrder.remarks,
      amountDelta: changeOrder.amountDelta,
      createdAt: changeOrder.createdAt,
      confirmedAt: changeOrder.confirmedAt,
    },
    lines: changeOrder.lines.map((line) => ({
      description: line.description,
      amountDelta: line.amountDelta,
    })),
    project: {
      id: changeOrder.project.id,
      code: changeOrder.project.code,
      title: changeOrder.project.title,
    },
    quoteNumber: changeOrder.project.order?.quote?.number ?? null,
    orderNumber: changeOrder.project.order?.number ?? null,
    customer: changeOrder.project.customer
      ? {
          name: changeOrder.project.customer.name,
          companyName: changeOrder.project.customer.companyName,
          phone: changeOrder.project.customer.phone,
          email: changeOrder.project.customer.email,
          address: changeOrder.project.customer.address,
        }
      : null,
    company: company
      ? {
          companyName: company.companyName,
          tagline: company.tagline,
          address: company.address,
          phone: company.phone,
          email: company.email,
          logoDataUrl: company.logoDataUrl,
          footerText: company.footerText,
        }
      : null,
    createdBy: changeOrder.createdBy
      ? {
          name: changeOrder.createdBy.name,
          email: changeOrder.createdBy.email,
          phoneDigits: changeOrder.createdBy.phoneDigits,
        }
      : null,
  }
}
