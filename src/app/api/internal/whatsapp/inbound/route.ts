import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { getWhatsAppConfig } from '@/lib/whatsapp/config'
import { processWhatsAppInboundText } from '@/lib/whatsapp/processInbound'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function extractBearer(request: Request): string {
  const h = request.headers.get('authorization') || ''
  if (h.startsWith('Bearer ')) return h.slice(7).trim()
  return (request.headers.get('x-bridge-secret') || '').trim()
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a || '', 'utf8')
  const bufB = Buffer.from(b || '', 'utf8')
  if (bufA.length !== bufB.length || bufA.length === 0) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * Retired WS-BOT callback. Whatappbot does not call this route.
 * Inbound for the cloud gateway is POST /api/webhooks/whatappbot.
 *
 * Once Whatappbot is configured, this endpoint refuses the old
 * "return reply and let WS-BOT send it" protocol.
 */
export async function POST(request: Request) {
  const config = getWhatsAppConfig()
  if (config.provider === 'gateway' || config.projectToken) {
    return NextResponse.json(
      {
        ok: false,
        error: 'WS-BOT inbound is retired. Whatappbot posts to /api/webhooks/whatappbot.',
      },
      { status: 410 },
    )
  }

  if (!config.bridgeSecret) {
    return NextResponse.json(
      { ok: false, error: 'WHATSAPP_BRIDGE_SECRET not configured' },
      { status: 503 },
    )
  }

  if (!safeEqual(extractBearer(request), config.bridgeSecret)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }

  let body: { from?: string; text?: string; messageId?: string }
  try {
    body = (await request.json()) as { from?: string; text?: string; messageId?: string }
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 })
  }

  const from = String(body.from || '').replace(/\D/g, '')
  const text = typeof body.text === 'string' ? body.text : ''
  if (!from || !text.trim()) {
    return NextResponse.json(
      { ok: false, error: 'Need { from, text }' },
      { status: 400 },
    )
  }

  try {
    const reply = await processWhatsAppInboundText(from, text)
    return NextResponse.json({
      ok: true,
      reply: reply ?? null,
      ignored: reply == null,
      messageId: body.messageId || undefined,
    })
  } catch (e: unknown) {
    console.error('[whatsapp-bridge] inbound error', e)
    return NextResponse.json(
      {
        ok: true,
        reply: '系統處理時發生錯誤，請稍後再試或登入網頁操作。',
      },
      { status: 200 },
    )
  }
}
