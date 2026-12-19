import { vi } from 'vitest'

export function memoryStore(initial: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(initial))
  return {
    data,
    async put<T>(key: string, value: T): Promise<T> {
      data.set(key, value)
      return value
    },
    async get<T>(key: string): Promise<T | null> {
      return data.has(key) ? JSON.parse(JSON.stringify(data.get(key))) : null
    },
    async delete(key: string): Promise<void> {
      data.delete(key)
    },
  }
}

export function fakeVb(routes: Record<string, unknown>): Seen[] {
  const seen: Seen[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input)
    const key = `${init?.method ?? 'GET'} ${url.pathname}`
    seen.push({
      key,
      query: Object.fromEntries(url.searchParams.entries()),
      authorization: new Headers(init?.headers).get('authorization'),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    })
    if (!(key in routes)) {
      return new Response(JSON.stringify({ message: 'not found' }), { status: 404, headers: { 'content-type': 'application/json' } })
    }
    const value = routes[key]
    const reply = value instanceof FakeReply ? value : new FakeReply({ status: 200, body: value ?? {} })
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'content-type': 'application/json' } })
  }))
  return seen
}

export function hookContext({ store, propsValue = {}, payload }: { store: ReturnType<typeof memoryStore>, propsValue?: Record<string, unknown>, payload?: unknown }) {
  return Object.assign(Object.create(null), {
    store,
    propsValue,
    webhookUrl: 'https://automations.example.com/v1/webhooks/flow_1',
    server: SERVER,
    flows: { current: { id: 'flow_1', version: { id: 'fv_1' } } },
    project: { id: 'proj_1', externalId: async () => 'ws_acme' },
    payload: payload ?? { body: {}, headers: {}, queryParams: {} },
  })
}

export function signedPayload({ secret, event, sign, nowSeconds = Math.floor(Date.now() / 1000) }: { secret: string, event: unknown, sign: (params: { secret: string, timestamp: string, body: string }) => string, nowSeconds?: number }) {
  const rawBody = JSON.stringify({ event })
  const timestamp = String(nowSeconds)
  return {
    body: JSON.parse(rawBody),
    rawBody,
    headers: { 'x-vb-timestamp': timestamp, 'x-vb-signature': sign({ secret, timestamp, body: rawBody }) },
    queryParams: {},
  }
}

export class FakeReply {
  readonly status: number
  readonly body: unknown

  constructor({ status, body }: { status: number, body: unknown }) {
    this.status = status
    this.body = body
  }
}

export const SERVER = { apiUrl: 'https://automations.example.com/api/', publicUrl: 'https://automations.example.com/', token: 'engine-token' }
export const API = '/api/v1/vb/automations'

type Seen = { key: string, query: Record<string, string>, authorization: string | null, body: unknown }
