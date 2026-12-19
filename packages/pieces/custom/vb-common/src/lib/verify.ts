import { createHmac, timingSafeEqual } from 'crypto'

export const vbSignature = {
  sign({ secret, timestamp, body }: { secret: string, timestamp: string, body: string }): string {
    return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')
  },
  verify({ secret, payload, nowMs = Date.now() }: { secret: string, payload: SignedPayload, nowMs?: number }): boolean {
    const timestamp = headerOf({ headers: payload.headers, name: TIMESTAMP_HEADER })
    const signature = headerOf({ headers: payload.headers, name: SIGNATURE_HEADER })
    if (timestamp === undefined || signature === undefined) {
      return false
    }
    const seconds = Number(timestamp)
    if (!Number.isFinite(seconds) || Math.abs(nowMs / MS_PER_SECOND - seconds) > MAX_SKEW_SECONDS) {
      return false
    }
    const expected = Buffer.from(vbSignature.sign({ secret, timestamp, body: bodyText(payload) }), 'utf8')
    const given = Buffer.from(signature, 'utf8')
    return expected.length === given.length && timingSafeEqual(expected, given)
  },
}

function headerOf({ headers, name }: { headers: Record<string, string>, name: string }): string | undefined {
  const match = Object.entries(headers).find(([key]) => key.toLowerCase() === name)
  return match?.[1]
}

function bodyText(payload: SignedPayload): string {
  if (typeof payload.rawBody === 'string') {
    return payload.rawBody
  }
  if (Buffer.isBuffer(payload.rawBody)) {
    return payload.rawBody.toString('utf8')
  }
  return typeof payload.body === 'string' ? payload.body : JSON.stringify(payload.body)
}

const TIMESTAMP_HEADER = 'x-vb-timestamp'
const SIGNATURE_HEADER = 'x-vb-signature'
const MS_PER_SECOND = 1000
const MAX_SKEW_SECONDS = 300

type SignedPayload = {
  body: unknown
  rawBody?: unknown
  headers: Record<string, string>
}
