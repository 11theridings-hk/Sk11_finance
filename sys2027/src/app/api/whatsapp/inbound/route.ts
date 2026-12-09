import { after, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { verifyInboundHmac } from '@/lib/whatsapp/hmac'
import {
  processInboundEvent,
  type InboundPayload,
} from '@/lib/whatsapp/process-inbound'

/**
 * WhatsApp Gateway inbound webhook (Whatappbot contract).
 * Verify HMAC on raw body → dedupe eventId → ack 2xx quickly → process async.
 * Gateway AbortSignal timeout is 8000ms; do not wait for AI / outbound inside the request.
 */
export async function POST(request: Request) {
  const { isModuleActive } = await import('@/lib/modules')
  if (!(await isModuleActive('whatsapp'))) {
    return NextResponse.json({ ok: false, error: 'whatsapp_module_disabled' }, { status: 503 })
  }

  const secret = process.env.WA_INBOUND_WEBHOOK_SECRET?.trim()
  if (!secret) {
    return NextResponse.json({ ok: false, error: 'webhook_not_configured' }, { status: 503 })
  }

  const rawBodyUtf8 = await request.text()
  const timestamp = request.headers.get('x-wa-timestamp') || ''
  const signature = request.headers.get('x-wa-signature') || ''

  const verified = verifyInboundHmac({
    secret,
    timestamp,
    signatureHex: signature,
    rawBodyUtf8,
  })
  if (!verified.ok) {
    return NextResponse.json({ ok: false, error: verified.error }, { status: 401 })
  }

  let payload: InboundPayload
  try {
    payload = JSON.parse(rawBodyUtf8) as InboundPayload
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_json' }, { status: 400 })
  }

  const eventId = String(payload.eventId || '').trim()
  if (!eventId) {
    return NextResponse.json({ ok: false, error: 'missing_eventId' }, { status: 400 })
  }

  const expectedProjectId = process.env.WA_PROJECT_ID?.trim()
  const inboundProjectId = String(payload.projectId || '').trim()
  if (expectedProjectId && inboundProjectId && inboundProjectId !== expectedProjectId) {
    // Ack so gateway does not retry storms; ignore mismatched project.
    return NextResponse.json({
      ok: true,
      handled: false,
      reason: 'project_mismatch',
    })
  }

  const existing = await prisma.inboundWhatsAppEvent.findUnique({ where: { eventId } })
  if (existing) {
    return NextResponse.json({ ok: true, deduped: true })
  }

  const row = await prisma.inboundWhatsAppEvent.create({
    data: {
      eventId,
      payload: payload as object,
    },
  })

  after(async () => {
    try {
      const result = await processInboundEvent(payload)
      await prisma.inboundWhatsAppEvent.update({
        where: { id: row.id },
        data: {
          processed: true,
          processedAt: new Date(),
          processError: result.handled ? null : result.reason,
        },
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'process_failed'
      await prisma.inboundWhatsAppEvent.update({
        where: { id: row.id },
        data: {
          processed: false,
          processedAt: new Date(),
          processError: message,
        },
      })
    }
  })

  return NextResponse.json({ ok: true, accepted: true, eventId })
}
