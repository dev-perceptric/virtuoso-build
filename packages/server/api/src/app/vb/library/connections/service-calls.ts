import { isNil, tryCatch } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { z } from 'zod'
import { ConnectedKind } from './connection-types'

export const serviceHttp = {
    async send({ method, url, headers, query, body }: ServiceRequest): Promise<ServiceAnswer> {
        const response = await safeHttp.axios.request<unknown>({
            url,
            method,
            headers,
            params: query,
            data: body,
            maxRedirects: 0,
            maxContentLength: MAX_BYTES,
            timeout: TIMEOUT_MS,
            signal: AbortSignal.timeout(TIMEOUT_MS),
            validateStatus: () => true,
        })
        return {
            status: response.status,
            body: response.data,
            headers: Object.fromEntries(Object.entries(response.headers).flatMap(([name, value]) => isNil(value) ? [] : [[name.toLowerCase(), String(value)]])),
        }
    },
}

export const serviceCalls = ({ kind, access, headers, pauseMs, isPatient }: ServiceCallsParams) => {
    const state = { nextAt: 0 }

    async function call({ hasRenewed = false, attempt = 0, ...request }: CallParams): Promise<ServiceAnswer> {
        await pause(state.nextAt - Date.now())
        state.nextAt = Date.now() + pauseMs()
        const token = await access.token()
        const { data: answer } = await tryCatch(() => serviceHttp.send({ ...request, headers: { ...headers, Authorization: `Bearer ${token}` } }))
        const isBusy = isNil(answer) || answer.status === 429 || answer.status >= 500 || (answer.status === 403 && isRateLimit(answer))
        if (isBusy) {
            const waitMs = waitFor({ answer, attempt })
            if (attempt >= (isPatient ? MANY_TRIES : FEW_TRIES) || waitMs > MAX_WAIT_MS) {
                throw new ServiceProblem({ kind, reason: 'unreachable' })
            }
            await pause(isPatient ? waitMs : Math.min(waitMs, MAX_SHORT_WAIT_MS))
            return call({ ...request, hasRenewed, attempt: attempt + 1 })
        }
        if (answer.status === 401) {
            if (hasRenewed) {
                throw new ServiceProblem({ kind, reason: 'refused' })
            }
            await access.renew({ stale: token })
            return call({ ...request, attempt, hasRenewed: true })
        }
        if (answer.status === 400) {
            throw new ServiceProblem({ kind, reason: 'not_understood' })
        }
        if (answer.status === 403) {
            throw new ServiceProblem({ kind, reason: 'refused', detail: messageOf(answer) })
        }
        return answer
    }

    return {
        call,
        async read<T>({ schema, ...request }: CallParams & { schema: z.ZodType<T> }): Promise<T | null> {
            const answer = await call(request)
            if (GONE.includes(answer.status)) {
                return null
            }
            return understood({ kind, schema, answer })
        },
    }
}

export class ServiceProblem extends Error {
    readonly kind: ConnectedKind
    readonly reason: ServiceProblemReason
    readonly detail: string

    constructor({ kind, reason, detail = '' }: { kind: ConnectedKind, reason: ServiceProblemReason, detail?: string }) {
        super(`${kind}_${reason}`)
        this.name = 'ServiceProblem'
        this.kind = kind
        this.reason = reason
        this.detail = detail
    }

    get code(): string {
        return `${this.kind}_${this.reason === 'not_understood' ? 'unreachable' : this.reason}`
    }
}

export const serviceAnswers = { understood, messageOf }

function understood<T>({ kind, schema, answer }: { kind: ConnectedKind, schema: z.ZodType<T>, answer: ServiceAnswer }): T {
    const { data } = schema.safeParse(answer.body)
    if (answer.status >= 300 || isNil(data)) {
        throw new ServiceProblem({ kind, reason: 'not_understood', detail: `${answer.status} ${messageOf(answer)}` })
    }
    return data
}

function messageOf(answer: ServiceAnswer): string {
    return (Refusal.safeParse(answer.body).data?.message ?? '').slice(0, MAX_MESSAGE)
}

function isRateLimit(answer: ServiceAnswer): boolean {
    return !isNil(answer.headers['retry-after']) || answer.headers['x-ratelimit-remaining'] === '0' || /rate limit/i.test(messageOf(answer))
}

function waitFor({ answer, attempt }: { answer: ServiceAnswer | null, attempt: number }): number {
    const seconds = Number(answer?.headers['retry-after'])
    if (seconds > 0) {
        return seconds * 1000
    }
    const resetAt = Number(answer?.headers['x-ratelimit-reset']) * 1000
    if (answer?.headers['x-ratelimit-remaining'] === '0' && resetAt > Date.now()) {
        return resetAt - Date.now()
    }
    return 1000 * 2 ** attempt
}

async function pause(ms: number): Promise<void> {
    if (ms > 0) {
        await new Promise((resolve) => setTimeout(resolve, ms))
    }
}

const TIMEOUT_MS = 60_000
const MAX_BYTES = 20 * 1024 * 1024
const MANY_TRIES = 6
const FEW_TRIES = 2
const MAX_WAIT_MS = 60_000
const MAX_SHORT_WAIT_MS = 3_000
const MAX_MESSAGE = 200
const GONE = [404, 410]
const Refusal = z.object({ message: z.string().optional() })

export type ServiceProblemReason = 'sign_in' | 'refused' | 'unreachable' | 'not_understood' | 'not_set_up' | 'no_access'

export type ServiceAccess = {
    token: () => Promise<string>
    renew: ({ stale }: { stale: string }) => Promise<void>
}

export type ServiceRequest = {
    method: 'GET' | 'POST'
    url: string
    headers?: Record<string, string>
    query?: Record<string, string>
    body?: Record<string, unknown>
}

export type ServiceAnswer = {
    status: number
    body: unknown
    headers: Record<string, string>
}

export type ServiceCalls = ReturnType<typeof serviceCalls>

type CallParams = Omit<ServiceRequest, 'headers'> & { hasRenewed?: boolean, attempt?: number }

type ServiceCallsParams = {
    kind: ConnectedKind
    access: ServiceAccess
    headers: Record<string, string>
    pauseMs: () => number
    isPatient: boolean
}
