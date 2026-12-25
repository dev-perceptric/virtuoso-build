import { aiUtils } from '@activepieces/server-utils'
import { APICallError, LanguageModelV4GenerateResult, LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { vbAiPrice } from '../../src/app/vb/ai/ai-price'
import { vbAiUsageService } from '../../src/app/vb/ai/ai-usage.service'
import { vbLocalAi } from '../../src/app/vb/ai/local-ai'
import { FakeSmtpServer, startFakeSmtpServer } from '../helpers/fake-smtp-server'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const USAGE_URL = '/api/v1/vb/ai-usage'
const CHAT = '/api/v1/vb/chat/conversations'
const SECRET_KEY = 'sk-virtuosobuild-shared-key'
const PRICE = { input: 1, output: 10, cacheRead: 1, cacheWrite: 1.25 }

let app: FastifyInstance
let smtp: FakeSmtpServer
let operator: Account
let acme: Account
let oak: Account

beforeAll(async () => {
    smtp = await startFakeSmtpServer()
    Object.entries({
        AP_VB_WEB_URL: '',
        AP_VB_AGENT_URL: '',
        AP_ALLOW_OPEN_SIGN_UP: 'true',
        AP_VB_COMPANY_SPACES: 'true',
        AP_VB_AI_PROVIDER: 'openai',
        AP_VB_AI_API_KEY: SECRET_KEY,
        AP_VB_AI_MODEL: 'big-model',
        AP_VB_AI_FAST_MODEL: 'small-model',
        AP_VB_AI_PRICES: 'big-model=1/10,small-model=1/10',
        AP_VB_AI_MONTHLY_CAP_USD: '1',
        AP_SMTP_HOST: '127.0.0.1',
        AP_SMTP_PORT: String(smtp.port),
        AP_SMTP_USERNAME: 'user',
        AP_SMTP_PASSWORD: 'pass',
        AP_SMTP_SENDER_EMAIL: 'hello@virtuosobuild.test',
        AP_SMTP_TLS_REJECT_UNAUTHORIZED: 'false',
    }).forEach(([name, value]) => vi.stubEnv(name, value))
    app = await setupTestEnvironment({ fresh: true })
    operator = await signUp('operator@vb.test')
    acme = await signUp('ada@acme.test')
    oak = await signUp('maya@oak.test')
}, SETUP_TIMEOUT_MS)

afterAll(async () => {
    vi.unstubAllEnvs()
    await new Promise((resolve) => smtp.server.close(resolve))
})

beforeEach(async () => {
    vi.stubEnv('AP_VB_AI_LIMITS', 'true')
    vi.stubEnv('AP_VB_SHARED_CHATS', 'false')
    vi.stubEnv('AP_VB_AI_PRICES', 'big-model=1/10,small-model=1/10')
    smtp.messages.length = 0
    await databaseConnection().query('DELETE FROM "vb_ai_usage"')
    await databaseConnection().query('DELETE FROM "vb_ai_limit"')
    await databaseConnection().query('DELETE FROM "ai_provider"')
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('The shared key', () => {
    it('answers a brand new company without any setup, and counts what it cost', async () => {
        const model = useModel([text({ value: 'Hello Ada', input: 1000, output: 2000 })])
        expect(await ask({ account: acme, question: 'Hi' })).toBe('Hello Ada')
        expect(model.doGenerateCalls).toHaveLength(1)
        const summary = await usageOf(acme)
        expect(summary).toMatchObject({ enabled: true, key: 'shared', state: 'ok', limitUsd: 1, ceilingUsd: 1, lines: [{ source: 'chat', calls: 1 }] })
        expect(summary.usedUsd).toBeCloseTo(0.021)
    })

    it('never shows the key to anyone', async () => {
        const replies = await Promise.all([
            call({ account: operator, method: 'GET', url: USAGE_URL }),
            call({ account: operator, method: 'GET', url: `${USAGE_URL}/companies` }),
            call({ account: acme, method: 'GET', url: `${USAGE_URL}/status` }),
            call({ account: operator, method: 'GET', url: '/api/v1/ai-providers' }),
            call({ account: operator, method: 'GET', url: '/api/v1/flags' }),
        ])
        replies.forEach((reply) => expect(reply.body).not.toContain(SECRET_KEY))
    })

    it('stays unused when nobody knows its price', async () => {
        vi.stubEnv('AP_VB_AI_PRICES', '')
        vi.spyOn(vbAiPrice, 'find').mockResolvedValue(null)
        const model = useModel([text({ value: 'free lunch' })])
        expect(await ask({ account: acme, question: 'Hi' })).toContain('No AI model is set up yet')
        expect(model.doGenerateCalls).toHaveLength(0)
    })

    it('does nothing while the switch is off', async () => {
        vi.stubEnv('AP_VB_AI_LIMITS', 'false')
        const model = useModel([text({ value: 'Hello' })])
        expect(await ask({ account: acme, question: 'Hi' })).toContain('No AI model is set up yet')
        expect(model.doGenerateCalls).toHaveLength(0)
        expect((await call({ account: acme, method: 'GET', url: `${USAGE_URL}/status` })).json()).toEqual({ enabled: false, state: 'ok' })
    })

    it('steps aside for a company with its own key, even a broken one', async () => {
        await addOwnKey(acme)
        const model = useModel([text({ value: 'Hello' })])
        await ask({ account: acme, question: 'Hi' })
        const usedShared = vi.mocked(aiUtils.createModel).mock.calls.some(([params]) => JSON.stringify(params).includes(SECRET_KEY))
        expect(usedShared).toBe(false)
        expect((await usageOf(acme)).key).toBe('own')
        expect(model.doGenerateCalls.length).toBeLessThanOrEqual(1)
    })
})

describe('The monthly limit', () => {
    it('makes no AI call once the limit is reached, and says why', async () => {
        await spend({ account: acme, usd: 1 })
        const model = useModel([text({ value: 'never' })])
        expect(await ask({ account: acme, question: 'Hi' })).toContain('used its AI limit for this month')
        expect(model.doGenerateCalls).toHaveLength(0)
        expect((await call({ account: acme, method: 'GET', url: `${USAGE_URL}/status` })).json()).toEqual({ enabled: true, state: 'stopped' })
    })

    it('stops the automation step the same way', async () => {
        await spend({ account: acme, usd: 1 })
        const model = useModel([text({ value: 'never' })])
        const result = await vbLocalAi.run({ task: 'generate', body: { prompt: 'Hi' }, platformId: acme.platformId, projectId: acme.projectId, log: app.log })
        expect(result).toMatchObject({ status: StatusCodes.PAYMENT_REQUIRED, data: { code: 'ai_limit_reached' } })
        expect(model.doGenerateCalls).toHaveLength(0)
    })

    it('counts an agent under its own name, then stops it at the limit', async () => {
        const agents = '/api/v1/vb/agents'
        const agent = (await call({ account: acme, method: 'POST', url: agents, body: { projectId: acme.projectId, name: 'Lead sorter' } })).json<{ id: string }>()
        const runAgent = async (): Promise<Record<string, unknown>> => {
            const run = (await call({ account: acme, method: 'POST', url: `${agents}/${agent.id}/runs`, body: { prompt: 'Sort the leads' } })).json<{ id: string }>()
            return vi.waitFor(async () => {
                const current = (await call({ account: acme, method: 'GET', url: `${agents}/runs/${run.id}` })).json<Record<string, unknown>>()
                expect(current.status).not.toBe('running')
                return current
            }, { timeout: 10_000, interval: 50 })
        }
        const model = useModel([toolCall({ name: 'finish', args: '{"answer":"Sorted"}', input: 1000, output: 2000 })])
        expect(await runAgent()).toMatchObject({ status: 'succeeded', output: { answer: 'Sorted' } })
        expect((await usageOf(acme)).lines).toMatchObject([{ source: 'agent', agentName: 'Lead sorter', calls: 1 }])
        await spend({ account: acme, usd: 1 })
        expect(await runAgent()).toMatchObject({ status: 'failed', error: 'ai_limit_reached' })
        expect(model.doGenerateCalls).toHaveLength(1)
    })

    it('stops in the middle of a long answer and keeps what was already spent', async () => {
        await spend({ account: acme, usd: 0.9 })
        const model = useModel([toolCall({ input: 1000, output: 9500 }), text({ value: 'never' })])
        expect(await ask({ account: acme, question: 'Hi' })).toContain('used its AI limit')
        expect(model.doGenerateCalls).toHaveLength(1)
        expect((await usageOf(acme)).usedUsd).toBeCloseTo(0.996)
    })

    it('shortens an answer so it cannot pass the limit', async () => {
        await spend({ account: acme, usd: 0.95 })
        const model = useModel([text({ value: 'short' })])
        await ask({ account: acme, question: 'Hi' })
        const allowed = model.doGenerateCalls[0]?.maxOutputTokens ?? 0
        expect(allowed).toBeGreaterThan(500)
        expect(allowed).toBeLessThan(5000)
    })

    it.runIf(process.env.AP_DB_TYPE === 'POSTGRES')('holds when many calls start at the same moment', async () => {
        const reserve = () => vbAiUsageService(app.log).reserve({
            call: { platformId: acme.platformId, projectId: acme.projectId, source: 'agent' },
            provider: 'openai' as never,
            modelId: 'big-model',
            price: PRICE,
            inputTokens: 0,
            wantedOutputTokens: 30_000,
        })
        const reservations = await Promise.all(Array.from({ length: 10 }, reserve))
        const promised = reservations.reduce((total, reservation) => total + (reservation?.outputTokens ?? 0) * 10 / 1_000_000, 0)
        expect(promised).toBeLessThanOrEqual(1.000001)
        expect(reservations.filter((reservation) => reservation !== null)).toHaveLength(4)
    })

    it('gives the money back when the AI provider refuses the call', async () => {
        useModel([], new APICallError({ message: 'overloaded', url: 'x', requestBodyValues: {}, statusCode: 400, isRetryable: false }))
        expect(await ask({ account: acme, question: 'Hi' })).toContain('Something went wrong')
        expect((await usageOf(acme)).usedUsd).toBe(0)
    })

    it('keeps the estimate when nobody knows whether the call was charged', async () => {
        useModel([], new Error('connection dropped half way'))
        await ask({ account: acme, question: 'Hi' })
        expect((await usageOf(acme)).usedUsd).toBeGreaterThan(0)
    })

    it('counts an answer that appears word by word at its real cost', async () => {
        vi.stubEnv('AP_VB_SHARED_CHATS', 'true')
        const live = useLiveModel()
        const { url } = await askLive({ account: acme, question: 'Hi' })
        live.push({ type: 'text-delta', id: 't', delta: 'Hello' })
        live.push({ type: 'text-end', id: 't' })
        live.push({ type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage: usage({ input: 1000, output: 2000 }) })
        live.close()
        await vi.waitFor(async () => expect((await call({ account: acme, method: 'GET', url })).json<LiveChat>().messages.at(-1)).toMatchObject({ status: 'done', text: 'Hello' }))
        expect((await usageOf(acme)).usedUsd).toBeCloseTo(0.021)
    })

    it('counts what was written when the person presses Stop', async () => {
        vi.stubEnv('AP_VB_SHARED_CHATS', 'true')
        const live = useLiveModel()
        const { url, answerId } = await askLive({ account: acme, question: 'Hi' })
        live.push({ type: 'text-delta', id: 't', delta: 'x'.repeat(3000) })
        await vi.waitFor(async () => expect((await call({ account: acme, method: 'GET', url })).json<LiveChat>().messages.at(-1)?.text).toHaveLength(3000))
        const reserved = (await usageOf(acme)).usedUsd
        await call({ account: acme, method: 'POST', url: `${url}/messages/${answerId}/stop` })
        await vi.waitFor(async () => expect((await usageOf(acme)).usedUsd).toBeLessThan(reserved))
        const { usedUsd } = await usageOf(acme)
        expect(usedUsd).toBeGreaterThan(0.01)
        expect(usedUsd).toBeLessThan(0.03)
    })

    it('starts again next month', async () => {
        await spend({ account: acme, usd: 1, created: '2020-01-15T00:00:00Z' })
        useModel([text({ value: 'Hello again' })])
        expect(await ask({ account: acme, question: 'Hi' })).toBe('Hello again')
    })

    it('emails the admins once at 80% and once when it stops', async () => {
        await spend({ account: oak, usd: 0.8 })
        useModel([text({ value: 'one' }), text({ value: 'two' })])
        await ask({ account: oak, question: 'Hi' })
        await ask({ account: oak, question: 'Hi' })
        await vi.waitFor(() => expect(subjectsTo('maya@oak.test')).toEqual(['You have used 80% of this month\'s AI limit']))
        await spend({ account: oak, usd: 0.3 })
        await ask({ account: oak, question: 'Hi' })
        await ask({ account: oak, question: 'Hi' })
        await vi.waitFor(() => expect(subjectsTo('maya@oak.test')).toContain('Your AI limit for this month is reached'))
        expect(subjectsTo('maya@oak.test')).toHaveLength(2)
    })
})

describe('Who can see and change it', () => {
    it('keeps companies apart', async () => {
        await spend({ account: acme, usd: 0.5 })
        expect((await usageOf(oak)).usedUsd).toBe(0)
        await spend({ account: acme, usd: 0.5 })
        useModel([text({ value: 'Hello Maya' })])
        expect(await ask({ account: oak, question: 'Hi' })).toBe('Hello Maya')
    })

    it('lets an admin lower the limit but not go past the operator\'s maximum', async () => {
        const tooHigh = await call({ account: acme, method: 'POST', url: `${USAGE_URL}/limit`, body: { limitUsd: 50 } })
        expect(tooHigh.statusCode).toBe(StatusCodes.CONFLICT)
        const lower = await call({ account: acme, method: 'POST', url: `${USAGE_URL}/limit`, body: { limitUsd: 0.4 } })
        expect(lower.json()).toMatchObject({ limitUsd: 0.4, ceilingUsd: 1 })
        expect((await usageOf(oak)).limitUsd).toBe(1)
    })

    it('only the server operator sees every company and raises a maximum', async () => {
        await spend({ account: acme, usd: 1 })
        const url = `${USAGE_URL}/companies`
        const raise = { ceilingUsd: 20 }
        const byAcme = await Promise.all([
            call({ account: acme, method: 'GET', url }),
            call({ account: acme, method: 'POST', url: `${url}/${acme.platformId}/ceiling`, body: raise }),
        ])
        expect(byAcme.map((reply) => reply.statusCode)).toEqual([StatusCodes.FORBIDDEN, StatusCodes.FORBIDDEN])
        const companies = await call({ account: operator, method: 'GET', url })
        expect(companies.json<{ platformId: string, usedUsd: number, state: string }[]>()).toEqual(expect.arrayContaining([
            expect.objectContaining({ platformId: acme.platformId, usedUsd: 1, state: 'stopped' }),
            expect.objectContaining({ platformId: oak.platformId, usedUsd: 0, state: 'ok' }),
        ]))
        expect((await call({ account: operator, method: 'POST', url: `${url}/${acme.platformId}/ceiling`, body: raise })).statusCode).toBe(StatusCodes.NO_CONTENT)
        expect(await usageOf(acme)).toMatchObject({ limitUsd: 20, ceilingUsd: 20, state: 'ok' })
    })
})

async function signUp(email: string): Promise<Account> {
    const response = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: 'Password1234!', firstName: 'Test', lastName: 'Person', trackEvents: false, newsLetter: false },
    })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return response.json<Account>()
}

async function call({ account, method, url, body }: { account: Account, method: 'GET' | 'POST', url: string, body?: Record<string, unknown> }) {
    return app.inject({ method, url, headers: { authorization: `Bearer ${account.token}` }, ...(body === undefined ? {} : { body }) })
}

async function ask({ account, question }: { account: Account, question: string }): Promise<string> {
    const chat = await call({ account, method: 'POST', url: CHAT, body: { projectId: account.projectId } })
    const answered = await call({ account, method: 'POST', url: `${CHAT}/${chat.json<{ id: string }>().id}/messages`, body: { text: question } })
    expect(answered.statusCode).toBe(StatusCodes.OK)
    return answered.json<{ messages: { text: string }[] }>().messages.at(-1)?.text ?? ''
}

async function askLive({ account, question }: { account: Account, question: string }): Promise<{ url: string, answerId: string }> {
    const chat = await call({ account, method: 'POST', url: CHAT, body: { projectId: account.projectId } })
    const url = `${CHAT}/${chat.json<{ id: string }>().id}`
    const sent = await call({ account, method: 'POST', url: `${url}/messages`, body: { text: question } })
    expect(sent.statusCode, sent.body).toBe(StatusCodes.OK)
    return { url, answerId: sent.json<LiveChat>().messages.at(-1)?.id ?? '' }
}

function useLiveModel(): { push: (part: LanguageModelV4StreamPart) => void, close: () => void } {
    const { readable, writable } = new TransformStream<LanguageModelV4StreamPart, LanguageModelV4StreamPart>({ start: (controller) => controller.enqueue({ type: 'text-start', id: 't' }) }, { highWaterMark: 100 }, { highWaterMark: 100 })
    const writer = writable.getWriter()
    vi.spyOn(aiUtils, 'createModel').mockReturnValue(new MockLanguageModelV4({ doStream: async () => ({ stream: readable }) }))
    return {
        push: (part) => {
            writer.write(part).catch(() => undefined)
        },
        close: () => {
            writer.close().catch(() => undefined)
        },
    }
}

async function usageOf(account: Account): Promise<Summary> {
    const response = await call({ account, method: 'GET', url: USAGE_URL })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return response.json<Summary>()
}

async function spend({ account, usd, created }: { account: Account, usd: number, created?: string }): Promise<void> {
    await databaseConnection().getRepository('vb_ai_usage').insert({
        id: `spend_${Math.random().toString(36).slice(2, 14)}`,
        ...(created === undefined ? {} : { created }),
        platformId: account.platformId,
        projectId: account.projectId,
        source: 'chat',
        provider: 'openai',
        model: 'big-model',
        sharedKey: true,
        status: 'done',
        costUsd: usd,
    })
}

async function addOwnKey(account: Account): Promise<void> {
    await databaseConnection().getRepository('ai_provider').insert({
        id: 'own_key',
        platformId: account.platformId,
        provider: 'openai',
        displayName: 'Our key',
        auth: { iv: '00', data: '00' },
        config: {},
        status: 'unverified',
        statusVersion: 0,
    })
}

function subjectsTo(email: string): string[] {
    return smtp.messages.filter((message) => message.to.includes(email)).map((message) => /^Subject: (.*)$/m.exec(message.raw)?.[1]?.trim() ?? '')
}

function useModel(results: LanguageModelV4GenerateResult[], error?: Error): MockLanguageModelV4 {
    const queue = [...results]
    const model = new MockLanguageModelV4({
        doGenerate: async () => {
            const next = queue.shift()
            if (next === undefined) {
                throw error ?? new Error('no more answers')
            }
            return next
        },
    })
    vi.spyOn(aiUtils, 'createModel').mockReturnValue(model)
    return model
}

function toolCall({ input, output, name = 'vb_list_agents', args = '{}' }: { input: number, output: number, name?: string, args?: string }): LanguageModelV4GenerateResult {
    return {
        content: [{ type: 'tool-call', toolCallId: 'call_1', toolName: name, input: args }],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage: usage({ input, output }),
        warnings: [],
    }
}

function text({ value, input = 10, output = 10 }: { value: string, input?: number, output?: number }): LanguageModelV4GenerateResult {
    return { content: [{ type: 'text', text: value }], finishReason: { unified: 'stop', raw: undefined }, usage: usage({ input, output }), warnings: [] }
}

function usage({ input, output }: { input: number, output: number }): LanguageModelV4GenerateResult['usage'] {
    return {
        inputTokens: { total: input, noCache: input, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: output, text: output, reasoning: undefined },
    }
}

type Account = {
    id: string
    token: string
    projectId: string
    platformId: string
}

type Summary = {
    key: string
    state: string
    usedUsd: number
    limitUsd: number
    ceilingUsd: number
    lines: { source: string, calls: number }[]
}

type LiveChat = { messages: { id: string, text: string, status: string }[] }
