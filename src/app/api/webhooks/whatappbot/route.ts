import { after, NextResponse } from 'next/server'
import { getWhatsAppConfig } from '@/lib/whatsapp/config'
import { handleWhatappbotInbound } from '@/lib/whatsapp/gatewayInbound'
import { parseInboundEvent, verifyWebhookSignature } from '@/lib/whatsapp/gatewayProtocol'
import { hasWhatsAppInboundEvent } from '@/lib/whatsapp/messageLog'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
/** Inbound work (commands, optional LLM) runs in after() past the gateway's 8s webhook wait. */
export const maxDuration = 60

/**
 * Whatappbot cloud-gateway inbound webhook.
 * POST /api/webhooks/whatappbot
 *
 * The gateway signs the raw body: hex HMAC-SHA256 of `${x-wa-timestamp}.${body}`
 * with the project's inboundWebhookSecret. SK11 answers 200 quickly, then
 * enqueues any reply with POST /v1/messages. The response body is not sent to WhatsApp.
 */
export async function POST(request: Request) {
  const config = getWhatsAppConfig()
  if (!config.inboundWebhookSecret) {
    return NextResponse.json(
      { ok: false, error: 'WA_INBOUND_WEBHOOK_SECRET not configured' },
      { status: 503 },
    )
  }

  const rawBody = await request.text()
  const verified = verifyWebhookSignature({
    secret: config.inboundWebhookSecret,
    timestamp: request.headers.get('x-wa-timestamp') || '',
    body: rawBody,
    signature: request.headers.get('x-wa-signature') || '',
  })
  if (!verified.ok) {
    return NextResponse.json({ ok: false, error: verified.reason }, { status: 401 })
  }

  let event
  try {
    event = parseInboundEvent(JSON.parse(rawBody) as unknown)
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_body' }, { status: 400 })
  }
  if (!event) {
    return NextResponse.json({ ok: false, error: 'invalid_body' }, { status: 400 })
  }

  if (config.projectId && event.projectId && event.projectId !== config.projectId) {
    return NextResponse.json({ ok: true, ignored: true, reason: 'project_mismatch' })
  }

  if (await hasWhatsAppInboundEvent(event.eventId)) {
    return NextResponse.json({ ok: true, duplicate: true })
  }

  const accepted = event
  after(async () => {
    try {
      if (await hasWhatsAppInboundEvent(accepted.eventId)) return
      await handleWhatappbotInbound(accepted)
    } catch (e: unknown) {
      console.error('[whatappbot] inbound failed', e)
    }
  })

  return NextResponse.json({ ok: true, accepted: true, eventId: event.eventId })
}
