import { describe, expect, test } from 'vitest'
import { vbSignature } from '../src'

const SECRET = 'whsec_test'
const NOW_MS = 1_800_000_000_000
const NOW_SECONDS = String(NOW_MS / 1000)

describe('vbSignature.verify', () => {
  test('accepts a body signed with the subscription secret', () => {
    const rawBody = JSON.stringify({ event: { kind: 'record.created' } })
    const payload = { body: JSON.parse(rawBody), rawBody, headers: { 'X-VB-Timestamp': NOW_SECONDS, 'X-VB-Signature': vbSignature.sign({ secret: SECRET, timestamp: NOW_SECONDS, body: rawBody }) } }
    expect(vbSignature.verify({ secret: SECRET, payload, nowMs: NOW_MS })).toBe(true)
  })

  test('rejects a body signed with another secret', () => {
    const rawBody = '{"event":{}}'
    const payload = { body: {}, rawBody, headers: { 'x-vb-timestamp': NOW_SECONDS, 'x-vb-signature': vbSignature.sign({ secret: 'other', timestamp: NOW_SECONDS, body: rawBody }) } }
    expect(vbSignature.verify({ secret: SECRET, payload, nowMs: NOW_MS })).toBe(false)
  })

  test('rejects a changed body', () => {
    const payload = { body: {}, rawBody: '{"event":{"kind":"x"}}', headers: { 'x-vb-timestamp': NOW_SECONDS, 'x-vb-signature': vbSignature.sign({ secret: SECRET, timestamp: NOW_SECONDS, body: '{"event":{}}' }) } }
    expect(vbSignature.verify({ secret: SECRET, payload, nowMs: NOW_MS })).toBe(false)
  })

  test('rejects an old timestamp', () => {
    const old = String(NOW_MS / 1000 - 600)
    const payload = { body: {}, rawBody: '{}', headers: { 'x-vb-timestamp': old, 'x-vb-signature': vbSignature.sign({ secret: SECRET, timestamp: old, body: '{}' }) } }
    expect(vbSignature.verify({ secret: SECRET, payload, nowMs: NOW_MS })).toBe(false)
  })

  test('rejects missing headers', () => {
    expect(vbSignature.verify({ secret: SECRET, payload: { body: {}, rawBody: '{}', headers: {} }, nowMs: NOW_MS })).toBe(false)
  })
})
