import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  customerFields,
  formatDocDate,
  formatHkd,
  ownerFields,
  quoteTotal,
  type QuoteDocumentData,
} from './quote-document'

/** Server-side PDF fallback (Latin-safe). Primary path is browser print → Save as PDF. */
export async function buildQuotePdf(data: QuoteDocumentData): Promise<Uint8Array> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 14
  let y = margin

  const company = data.company
  const total = quoteTotal(data.lines)

  if (company?.logoDataUrl) {
    try {
      doc.addImage(company.logoDataUrl, 'PNG', margin, y, 28, 14)
    } catch {
      // ignore
    }
  }

  const headerX = company?.logoDataUrl ? margin + 32 : margin
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text(company?.companyName || 'Quotation', headerX, y + 6)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  let headerY = y + 12
  for (const line of [
    company?.tagline,
    company?.address,
    [company?.phone, company?.email].filter(Boolean).join(' · '),
  ].filter(Boolean) as string[]) {
    doc.text(line, headerX, headerY)
    headerY += 4.5
  }

  y = Math.max(y + 22, headerY + 4)
  doc.setFontSize(16)
  doc.text('QUOTATION', margin, y)
  y += 8
  doc.setFontSize(10)
  doc.text(`No: ${data.quote.number}`, margin, y)
  doc.text(`Date: ${formatDocDate(data.quote.createdAt)}`, pageW / 2, y)
  y += 6
  doc.text(`Project: ${data.quote.title}`, margin, y)
  y += 6
  if (data.quote.workDate || data.quote.location) {
    const site = [
      data.quote.workDate ? `Work date: ${formatDocDate(data.quote.workDate)}` : null,
      data.quote.location ? `Location: ${data.quote.location}` : null,
    ]
      .filter(Boolean)
      .join(' · ')
    doc.text(site, margin, y)
    y += 6
  }
  y += 2

  const cust = customerFields(data.customer)
    .map((f) => `${f.label}: ${f.value}`)
    .join('\n')
  const own = ownerFields(data.owner, data.company)
    .map((f) => `${f.label}: ${f.value}`)
    .join('\n')

  doc.text('Customer', margin, y)
  y += 5
  doc.setFontSize(8)
  const custLines = doc.splitTextToSize(cust, pageW / 2 - margin - 2) as string[]
  doc.text(custLines, margin, y)
  doc.setFontSize(10)
  doc.text('Person-in-charge', pageW / 2, y - 5)
  doc.setFontSize(8)
  const ownLines = doc.splitTextToSize(own, pageW / 2 - margin - 2) as string[]
  doc.text(ownLines, pageW / 2, y)
  y += Math.max(custLines.length, ownLines.length) * 4 + 4

  autoTable(doc, {
    startY: y,
    head: [['Item / Description', 'Qty', 'Unit', 'Amount']],
    body: data.lines.map((line) => [
      line.description,
      String(line.quantity),
      formatHkd(line.unitPrice),
      formatHkd(line.amount),
    ]),
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [24, 24, 27], textColor: 255 },
    margin: { left: margin, right: margin },
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = ((doc as any).lastAutoTable?.finalY || y) + 8
  doc.setFontSize(11)
  doc.text(`Total: ${formatHkd(total)}`, pageW - margin, y, { align: 'right' })
  y += 10

  if (data.quote.notes) {
    if (y > pageH - 40) {
      doc.addPage()
      y = margin
    }
    doc.setFontSize(10)
    doc.text('Remarks', margin, y)
    y += 5
    doc.setFontSize(9)
    const noteLines = doc.splitTextToSize(data.quote.notes, pageW - margin * 2) as string[]
    doc.text(noteLines, margin, y)
    y += noteLines.length * 4 + 4
  }

  if (data.installments.length) {
    autoTable(doc, {
      startY: y,
      head: [['Stage', '%', 'Amount']],
      body: data.installments.map((item) => [item.label, `${item.percent}%`, formatHkd(item.amount)]),
      styles: { fontSize: 9, cellPadding: 2 },
      headStyles: { fillColor: [63, 63, 70], textColor: 255 },
      margin: { left: margin, right: margin },
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = ((doc as any).lastAutoTable?.finalY || y) + 8
  }

  if (data.quote.terms) {
    if (y > pageH - 40) {
      doc.addPage()
      y = margin
    }
    doc.setFontSize(8)
    doc.text('Terms & Conditions', margin, y)
    y += 4
    doc.setFontSize(7)
    const termLines = doc.splitTextToSize(data.quote.terms, pageW - margin * 2) as string[]
    doc.text(termLines, margin, y)
    y += termLines.length * 3.5 + 4
  }

  const payText = data.quote.paymentMethod || company?.bankInfo
  if (payText) {
    if (y > pageH - 40) {
      doc.addPage()
      y = margin
    }
    doc.setFontSize(9)
    doc.text('Payment Method', margin, y)
    y += 5
    doc.setFontSize(8)
    const payLines = doc.splitTextToSize(payText, pageW - margin * 2) as string[]
    doc.text(payLines, margin, y)
  }

  if (company?.footerText || company?.companyName) {
    doc.setFontSize(8)
    doc.setTextColor(120)
    doc.text(company.footerText || company.companyName || '', pageW / 2, pageH - 10, {
      align: 'center',
    })
  }

  return new Uint8Array(doc.output('arraybuffer'))
}
