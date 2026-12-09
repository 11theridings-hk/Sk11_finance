import { createHmac, timingSafeEqual } from 'crypto'

export function signInboundBody(secret: string, timestamp: string, rawBodyUtf8: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBodyUtf8}`, 'utf8').digest('hex')
}

export function verifyInboundHmac(opts: {
  secret: string
  timestamp: string
  signatureHex: string
  rawBodyUtf8: string
  nowMs?: number
  maxSkewSec?: number
}) {
  const nowSec = Math.floor((opts.nowMs ?? Date.now()) / 1000)
  const ts = Number(opts.timestamp)
  if (!Number.isFinite(ts)) return { ok: false as const, error: 'invalid_timestamp' }
  const skew = Math.abs(nowSec - ts)
  if (skew > (opts.maxSkewSec ?? 300)) return { ok: false as const, error: 'timestamp_skew' }

  const expected = signInboundBody(opts.secret, opts.timestamp, opts.rawBodyUtf8)
  const a = Buffer.from(expected, 'hex')
  const b = Buffer.from(String(opts.signatureHex).toLowerCase(), 'hex')
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false as const, error: 'bad_signature' }
  }
  return { ok: true as const }
}
