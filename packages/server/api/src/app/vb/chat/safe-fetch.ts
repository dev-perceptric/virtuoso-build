import { Readable } from 'stream'
import { safeHttp } from '@activepieces/server-utils'

export async function safeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const response = await safeHttp.axios.request({
        url,
        method: init?.method ?? 'GET',
        headers: Object.fromEntries(new Headers(init?.headers).entries()),
        data: typeof init?.body === 'string' ? init.body : undefined,
        responseType: 'stream',
        maxRedirects: 0,
        validateStatus: () => true,
        signal: init?.signal ?? undefined,
    })
    const headers = new Headers()
    Object.entries(response.headers).forEach(([name, value]) => {
        if (typeof value === 'string') {
            headers.set(name, value)
        }
    })
    const body = NO_BODY_STATUSES.includes(response.status) ? null : streamOf(response.data)
    return new Response(body, { status: response.status, headers })
}

function streamOf(data: unknown): ReadableStream<Uint8Array> | null {
    if (!(data instanceof Readable)) {
        return null
    }
    return new ReadableStream<Uint8Array>({
        async start(controller) {
            for await (const chunk of data) {
                controller.enqueue(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : new Uint8Array(chunk))
            }
            controller.close()
        },
        cancel() {
            data.destroy()
        },
    })
}

const NO_BODY_STATUSES = [101, 204, 205, 304]
