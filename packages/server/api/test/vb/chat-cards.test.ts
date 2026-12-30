import { apId } from '@activepieces/core-utils'
import { PropertyType } from '@activepieces/pieces-framework'
import { AppConnectionType, PackageType, PieceType } from '@activepieces/shared'
import { LanguageModelV4GenerateResult } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { mcpUtils } from '../../src/app/mcp/tools/mcp-utils'
import { vbLocalModel } from '../../src/app/vb/ai/local-model'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const CHAT = '/api/v1/vb/chat'
const MAILER = '@activepieces/piece-mailer'
const TIMER = '@activepieces/piece-schedule'
const WEEKLY_MAIL = {
    flowName: 'Weekly mail',
    trigger: { pieceName: TIMER, triggerName: 'every_week', input: {} },
    steps: [{ type: 'PIECE', displayName: 'Email the team', pieceName: MAILER, actionName: 'send_email', input: { to: 'team@oak.test' } }],
}

let app: FastifyInstance
let user: Account

beforeAll(async () => {
    process.env.AP_VB_WEB_URL = ''
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    app = await setupTestEnvironment({ fresh: true })
    await savePieces()
    user = await signUp('cards@vb.test')
}, SETUP_TIMEOUT_MS)

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Cards in chat', () => {
    it('shows a login card and the questions, and remembers them for the next turn', async () => {
        const model = useModel([
            toolCall({ name: 'vb_ask_to_connect', input: { pieceName: MAILER, why: 'So the mail can go out.' } }),
            toolCall({ name: 'vb_ask_questions', input: { questions: [{ question: 'Which day?', options: [{ label: 'Monday' }, { label: 'Friday' }] }, { question: 'Who gets it?' }] } }),
            text('Two quick things.'),
            text('Thanks!'),
        ])
        const id = await startChat()
        const answer = await ask({ id, text: 'Send a weekly mail' })
        expect(answer.cards).toEqual([
            { type: 'connect', pieceName: MAILER, appName: 'Mailer', why: 'So the mail can go out.' },
            { type: 'questions', questions: [
                { question: 'Which day?', options: [{ label: 'Monday' }, { label: 'Friday' }], many: false, allowOther: true },
                { question: 'Who gets it?', options: [], many: false, allowOther: true },
            ] },
        ])
        await ask({ id, text: 'Monday' })
        expect(JSON.stringify(model.doGenerateCalls.at(-1)?.prompt)).toContain('You showed a card that asked: Which day? Who gets it?')
    })

    it('asks for no login when the app needs none or does not exist', async () => {
        useModel([
            toolCall({ name: 'vb_ask_to_connect', input: { pieceName: TIMER, why: 'x' } }),
            toolCall({ name: 'vb_ask_to_connect', input: { pieceName: '@activepieces/piece-nothing', why: 'x' } }),
            text('No login needed.'),
        ])
        const answer = await ask({ id: await startChat(), text: 'hi' })
        expect(answer.cards).toEqual([])
    })

    it('fills the options from the connected app, and still asks when that fails', async () => {
        const resolve = vi.spyOn(mcpUtils, 'executePropertyResolution')
            .mockResolvedValueOnce({ status: 'options', options: [{ label: '#sales', value: 'C1' }, { label: '#support', value: 'C2' }] })
            .mockResolvedValueOnce({ status: 'failed', message: 'down' })
        const optionsFrom = { pieceName: MAILER, actionOrTriggerName: 'send_email', propertyName: 'to', connectionExternalId: 'team-mail' }
        useModel([
            toolCall({ name: 'vb_ask_questions', input: { questions: [{ question: 'Which list?', optionsFrom, allowOther: false }] } }),
            text('Pick one.'),
            toolCall({ name: 'vb_ask_questions', input: { questions: [{ question: 'Which list?', optionsFrom, allowOther: false }] } }),
            text('Pick one.'),
        ])
        const id = await startChat()
        const loaded = await ask({ id, text: 'hi' })
        expect(loaded.cards).toMatchObject([{ questions: [{ options: [{ label: '#sales' }, { label: '#support' }], allowOther: false }] }])
        expect(resolve.mock.calls[0][0]).toMatchObject({ projectId: user.projectId, auth: 'team-mail' })
        const failed = await ask({ id, text: 'again' })
        expect(failed.cards).toMatchObject([{ questions: [{ options: [], allowOther: true }] }])
    })

    it('shows the automation by itself, connects the app from the card and gets it ready', async () => {
        const flowId = await buildWeeklyMail()
        const before = await view({ flowId, account: user })
        expect(before.statusCode, before.body).toBe(StatusCodes.OK)
        expect(before.json()).toMatchObject({
            name: 'Weekly mail',
            isOn: false,
            isReady: false,
            testBy: 'run',
            missingApps: [{ pieceName: MAILER, appName: 'Mailer' }],
            steps: [{ appName: 'Schedule', needs: null }, { label: 'Email the team', appName: 'Mailer', needs: 'connection' }],
        })
        const early = await post({ url: `${CHAT}/automations/${flowId}/test`, token: user.token, body: {} })
        expect(early.statusCode).toBeGreaterThanOrEqual(400)

        await saveLogin({ account: user, externalId: 'team-mail' })
        const connected = await post({ url: `${CHAT}/automations/${flowId}/connection`, token: user.token, body: { pieceName: MAILER, externalId: 'team-mail' } })
        expect(connected.statusCode, connected.body).toBe(StatusCodes.OK)
        expect(connected.json()).toMatchObject({ isReady: true, missingApps: [], steps: [{ needs: null }, { needs: null }] })

        const test = await post({ url: `${CHAT}/automations/${flowId}/test`, token: user.token, body: {} })
        expect(test.statusCode, test.body).toBe(StatusCodes.CREATED)
        expect(test.json().runId).toBeTruthy()
    })

    it('refuses a login that is not in the project, and people from other projects', async () => {
        const flowId = await buildWeeklyMail()
        const stranger = await signUp('cards-other@vb.test')
        await saveLogin({ account: stranger, externalId: 'their-mail' })
        const wrong = await post({ url: `${CHAT}/automations/${flowId}/connection`, token: user.token, body: { pieceName: MAILER, externalId: 'their-mail' } })
        expect(wrong.statusCode).toBeGreaterThanOrEqual(400)
        const answers = await Promise.all([
            view({ flowId, account: stranger }),
            post({ url: `${CHAT}/automations/${flowId}/connection`, token: stranger.token, body: { pieceName: MAILER, externalId: 'their-mail' } }),
            post({ url: `${CHAT}/automations/${flowId}/test`, token: stranger.token, body: {} }),
        ])
        answers.forEach((answer) => expect([StatusCodes.FORBIDDEN, StatusCodes.NOT_FOUND]).toContain(answer.statusCode))
        expect((await view({ flowId, account: user })).json()).toMatchObject({ isReady: false })
    })
})

async function buildWeeklyMail(): Promise<string> {
    useModel([toolCall({ name: 'ap_build_flow', input: WEEKLY_MAIL }), text('It mails the team every week.')])
    const answer = await ask({ id: await startChat(), text: 'Mail the team every week' })
    expect(answer.cards).toEqual([{ type: 'automation', flowId: expect.any(String), name: 'Weekly mail' }])
    return String(answer.cards[0].flowId)
}

async function startChat(): Promise<string> {
    const made = await post({ url: `${CHAT}/conversations`, token: user.token, body: { projectId: user.projectId } })
    return made.json<{ id: string }>().id
}

async function ask({ id, text: question }: { id: string, text: string }): Promise<Answer> {
    const sent = await post({ url: `${CHAT}/conversations/${id}/messages`, token: user.token, body: { text: question } })
    expect(sent.statusCode, sent.body).toBe(StatusCodes.OK)
    return sent.json<{ messages: Answer[] }>().messages.at(-1) ?? { cards: [], text: '' }
}

function view({ flowId, account }: { flowId: string, account: Account }) {
    return app.inject({ method: 'GET', url: `${CHAT}/automations/${flowId}`, headers: { authorization: `Bearer ${account.token}` } })
}

async function saveLogin({ account, externalId }: { account: Account, externalId: string }): Promise<void> {
    const saved = await post({
        url: '/api/v1/app-connections',
        token: account.token,
        body: { externalId, displayName: externalId, pieceName: MAILER, pieceVersion: '1.0.0', projectId: account.projectId, type: AppConnectionType.SECRET_TEXT, value: { type: AppConnectionType.SECRET_TEXT, secret_text: 'key' } },
    })
    expect(saved.statusCode, saved.body).toBe(StatusCodes.CREATED)
}

async function savePieces(): Promise<void> {
    const shared = {
        logoUrl: 'https://logo.test/app.png',
        description: 'App',
        authors: [],
        projectUsage: 0,
        minimumSupportedRelease: '0.0.0',
        maximumSupportedRelease: '9999.9.9',
        categories: [],
        version: '1.0.0',
        pieceType: PieceType.OFFICIAL,
        packageType: PackageType.REGISTRY,
    }
    await databaseConnection().getRepository('piece_metadata').save([
        {
            ...shared,
            id: apId(),
            name: MAILER,
            displayName: 'Mailer',
            auth: { type: PropertyType.SECRET_TEXT, displayName: 'Key', required: true },
            triggers: {},
            actions: { send_email: { name: 'send_email', displayName: 'Send email', description: 'Send', requireAuth: true, props: { to: { type: PropertyType.SHORT_TEXT, displayName: 'To', required: true } } } },
        },
        {
            ...shared,
            id: apId(),
            name: TIMER,
            displayName: 'Schedule',
            triggers: { every_week: { name: 'every_week', displayName: 'Every week', description: 'Weekly', requireAuth: false, props: {}, type: 'POLLING', sampleData: {} } },
            actions: {},
        },
    ])
}

async function signUp(email: string): Promise<Account> {
    const response = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: 'Password1234!', firstName: 'Card', lastName: 'User', trackEvents: false, newsLetter: false },
    })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return response.json<Account>()
}

function post({ url, token, body }: { url: string, token: string, body: Record<string, unknown> }) {
    return app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${token}` }, body })
}

function useModel(results: LanguageModelV4GenerateResult[]): MockLanguageModelV4 {
    const model = new MockLanguageModelV4({ doGenerate: results })
    vi.spyOn(vbLocalModel, 'forProject').mockResolvedValue(model)
    return model
}

function toolCall({ name, input }: { name: string, input: Record<string, unknown> }): LanguageModelV4GenerateResult {
    return {
        content: [{ type: 'tool-call', toolCallId: `call_${name}`, toolName: name, input: JSON.stringify(input) }],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage: USAGE,
        warnings: [],
    }
}

function text(value: string): LanguageModelV4GenerateResult {
    return { content: [{ type: 'text', text: value }], finishReason: { unified: 'stop', raw: undefined }, usage: USAGE, warnings: [] }
}

const USAGE = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
}

type Account = { token: string, projectId: string }
type Answer = { text: string, cards: { type: string, flowId?: string }[] }
