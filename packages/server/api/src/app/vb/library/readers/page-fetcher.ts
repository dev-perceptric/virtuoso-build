import { gunzipSync } from 'node:zlib'
import { isNil, tryCatch } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { READER_NAME } from './robots'

export const pageFetcher = {
    async get({ url, accept }: { url: URL, accept: (contentType: string) => boolean }): Promise<FetchedPage> {
        let current = url
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            const { data: response, error } = await tryCatch(() => safeHttp.axios.request<ArrayBuffer>({
                url: current.toString(),
                method: 'GET',
                headers: { 'User-Agent': `${READER_NAME}/1.0 (+https://virtuosobuild.com)`, Accept: 'text/html,application/xhtml+xml,text/plain,application/xml;q=0.8' },
                responseType: 'arraybuffer',
                maxRedirects: 0,
                maxContentLength: MAX_BYTES,
                timeout: TIMEOUT_MS,
                signal: AbortSignal.timeout(TIMEOUT_MS),
                validateStatus: () => true,
            }))
            if (isNil(response)) {
                return { ok: false, reason: safeHttp.isSsrfFilterError(error) ? 'private_address' : 'unreachable' }
            }
            const location = response.headers['location']
            if (response.status >= 300 && response.status < 400 && typeof location === 'string') {
                const next = urlOf({ address: location, base: current })
                if (isNil(next)) {
                    return { ok: false, reason: 'unreachable' }
                }
                current = next
                continue
            }
            if (response.status >= 400) {
                return { ok: false, reason: GONE_STATUSES.includes(response.status) ? 'not_found' : response.status >= 500 || response.status === TOO_MANY_REQUESTS ? 'unreachable' : 'refused' }
            }
            const contentType = String(response.headers['content-type'] ?? '')
            if (!accept(contentType)) {
                return { ok: false, reason: 'not_a_page' }
            }
            return textOf({ bytes: Buffer.from(response.data), url: current, contentType })
        }
        return { ok: false, reason: 'unreachable' }
    },
    urlOf,
}

function textOf({ bytes, url, contentType }: { bytes: Buffer, url: URL, contentType: string }): FetchedPage {
    const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b
    const plain = isGzip ? unzip(bytes) : bytes
    if (isNil(plain)) {
        return { ok: false, reason: 'unreachable' }
    }
    const start = plain.subarray(0, CHARSET_SEARCH_BYTES).toString('latin1')
    const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(`${contentType} ${start}`)?.[1] ?? 'utf-8'
    return { ok: true, url, contentType, text: decode({ bytes: plain, charset }) }
}

function unzip(bytes: Buffer): Buffer | null {
    try {
        return gunzipSync(bytes, { maxOutputLength: MAX_BYTES })
    }
    catch {
        return null
    }
}

function decode({ bytes, charset }: { bytes: Buffer, charset: string }): string {
    try {
        return new TextDecoder(charset).decode(bytes)
    }
    catch {
        return new TextDecoder('utf-8').decode(bytes)
    }
}

function urlOf({ address, base }: { address: string, base?: URL }): URL | null {
    try {
        const url = new URL(address, base)
        return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
    }
    catch {
        return null
    }
}

const MAX_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 20_000
const MAX_REDIRECTS = 5
const CHARSET_SEARCH_BYTES = 2048
const TOO_MANY_REQUESTS = 429
const GONE_STATUSES = [404, 410]

export type FetchProblem = 'private_address' | 'unreachable' | 'not_found' | 'refused' | 'not_a_page'

export type FetchedPage =
    | { ok: true, url: URL, contentType: string, text: string }
    | { ok: false, reason: FetchProblem }
