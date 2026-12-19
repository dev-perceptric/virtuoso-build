import { createHmac, timingSafeEqual } from 'crypto'
import { isNil } from '@activepieces/core-utils'

export const callbackSignature = {
    sign({ secret, body, timestamp }: { secret: string, body: string, timestamp: number }): SignedHeaders {
        return {
            [TIMESTAMP_HEADER]: String(timestamp),
            [SIGNATURE_HEADER]: digest({ secret, payload: `${timestamp}.${body}` }),
        }
    },
    verify({ secret, body, headers, now }: VerifyParams): boolean {
        const timestamp = Number(headerOf({ headers, name: TIMESTAMP_HEADER }))
        const signature = headerOf({ headers, name: SIGNATURE_HEADER })
        if (!Number.isFinite(timestamp) || isNil(signature) || Math.abs(now - timestamp) > MAX_SKEW_SECONDS) {
            return false
        }
        const expected = Buffer.from(digest({ secret, payload: `${timestamp}.${body}` }))
        const given = Buffer.from(signature)
        return expected.length === given.length && timingSafeEqual(expected, given)
    },
}

function digest({ secret, payload }: { secret: string, payload: string }): string {
    return createHmac('sha256', secret).update(payload).digest('hex')
}

function headerOf({ headers, name }: { headers: Record<string, string | string[] | undefined>, name: string }): string | null {
    const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name)
    const value = entry?.[1]
    if (Array.isArray(value)) {
        return value[0] ?? null
    }
    return value ?? null
}

const MAX_SKEW_SECONDS = 300

export const TIMESTAMP_HEADER = 'x-vb-timestamp'
export const SIGNATURE_HEADER = 'x-vb-signature'

type SignedHeaders = Record<string, string>

type VerifyParams = {
    secret: string
    body: string
    headers: Record<string, string | string[] | undefined>
    now: number
}
