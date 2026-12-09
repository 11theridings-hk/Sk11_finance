import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { loadQuoteDocument } from '@/lib/load-quote-document'
import { buildQuotePdf } from '@/lib/quote-pdf'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession().catch(() => null)
  if (!session) return new NextResponse('UNAUTHORIZED', { status: 401 })
  if (!can(session, 'viewQuotes')) {
    return new NextResponse('FORBIDDEN', { status: 403 })
  }

  const { id } = await params
  const data = await loadQuoteDocument(id)
  if (!data) return new NextResponse('NOT FOUND', { status: 404 })

  const bytes = await buildQuotePdf(data)
  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${data.quote.number}.pdf"`,
    },
  })
}
