import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import {
  inboundSenderDigits,
  parseInboundEvent,
  replyIdempotencyKey,
  signWebhookBody,
  verifyWebhookSignature,
} from './gatewayProtocol'

test('webhook signature is hex HMAC of timestamp.body', () => {
  const secret = 'test-secret'
  const timestamp = '1700000000'
  const body = '{"eventId":"evt-1","text":"幫助"}'
  const expected = createHmac('sha256', secret).update(`${timestamp}.${body}`, 'utf8').digest('hex')
  assert.equal(signWebhookBody(secret, timestamp, body), expected)
  assert.equal(
    verifyWebhookSignature({
      secret,
      timestamp,
      body,
      signature: expected,
      nowMs: 1700000000 * 1000,
    }).ok,
    true,
  )
  assert.deepEqual(
    verifyWebhookSignature({
      secret,
      timestamp,
      body: `${body} `,
      signature: expected,
      nowMs: 1700000000 * 1000,
    }),
    { ok: false, reason: 'bad_signature' },
  )
  assert.deepEqual(
    verifyWebhookSignature({
      secret,
      timestamp,
      body,
      signature: `sha256=${expected}`,
      nowMs: 1700000000 * 1000,
    }),
    { ok: false, reason: 'bad_signature' },
  )
  assert.deepEqual(
    verifyWebhookSignature({
      secret,
      timestamp: '1699990000',
      body,
      signature: signWebhookBody(secret, '1699990000', body),
      nowMs: 1700000000 * 1000,
    }),
    { ok: false, reason: 'timestamp_skew' },
  )
})

test('parse inbound event and sender digits', () => {
  const event = parseInboundEvent({
    eventId: 'true_85290000000@c.us_ABC',
    projectId: 'sk11',
    chatType: 'dm',
    chatId: '85290000000@c.us',
    senderPhone: '85290000000',
    text: '幫助',
    timestamp: '2026-12-07T00:00:00.000Z',
  })
  assert.ok(event)
  assert.equal(inboundSenderDigits(event!), '85290000000')
  assert.equal(replyIdempotencyKey(event!.eventId).startsWith('reply-'), true)

  const lid = parseInboundEvent({
    eventId: 'e2',
    chatType: 'dm',
    chatId: '1234567890123@lid',
    senderPhone: null,
    text: 'hi',
  })
  assert.equal(inboundSenderDigits(lid!), '')

  const group = parseInboundEvent({
    eventId: 'e3',
    chatType: 'group',
    chatId: '120363000000001@g.us',
    senderPhone: '85290000000',
    text: 'hello',
  })
  assert.equal(group?.chatType, 'group')
  assert.equal(inboundSenderDigits(group!), '85290000000')
  assert.equal(parseInboundEvent({ chatType: 'dm', text: 'x' }), null)
})
