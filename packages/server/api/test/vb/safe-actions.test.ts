import { apId } from '@activepieces/core-utils'
import { PropertyType } from '@activepieces/pieces-framework'
import { AppConnectionType, McpServerType, PackageType, PieceType, ProjectScopedMcpServer, WorkerJobType } from '@activepieces/shared'
import { LanguageModelV4GenerateResult } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { accessTokenManager } from '../../src/app/authentication/lib/access-token-manager'
import { databaseConnection } from '../../src/app/database/database-connection'
import { inAppChatTools } from '../../src/app/mcp/tools'
import { vbActingUser } from '../../src/app/vb/access/acting-user'
import { vbAgentRuntime } from '../../src/app/vb/agents/agent.service'
import { vbLocalModel } from '../../src/app/vb/ai/local-model'
import { vbApprovalSweep } from '../../src/app/vb/approvals/approval-sweep'
import { userInteractionWatcher } from '../../src/app/workers/user-interaction-watcher'
import { setupTestEnvironment } from '../helpers/test-setup'

const PASSWORD = 'Password1234!'
const SETUP_TIMEOUT_MS = 120_000
const PIECE = '@activepieces/piece-mailer'
const CHAT = '/api/v1/vb/chat/conversations'
const APPROVALS = '/api/v1/vb/approvals'
const AGENTS = '/api/v1/vb/agents'
const CONNECTIONS = '/api/v1/app-connections'
const EMAIL = { to: 'dana@client.test', subject: 'Hello' }

let app: FastifyInstance
let ada: Account
let bob: Account
let vic: Account
let projectId: string
let teamLogin: Connection
let adaLogin: Connection

beforeAll(async () => {
    process.env.AP_VB_WEB_URL = ''
    process.env.AP_VB_AGENT_URL = ''
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    process.env.AP_VB_COMPANY_SPACES = 'true'
    process.env.AP_VB_SAFE_ACTIONS = 'true'
    app = await setupTestEnvironment({ fresh: true })
    await signUp({ email: 'operator@vb.test' })
    ada = await signUp({ email: 'ada@acme.test' })
    const project = await call({ account: ada, method: 'POST', url: '/api/v1/projects', body: { displayName: 'Support' } })
    projectId = project.json<{ id: string }>().id
    bob = await signUp({ email: 'bob@acme.test', invitationToken: await invite({ email: 'bob@acme.test', role: 'Editor' }) })
    vic = await signUp({ email: 'vic@acme.test', invitationToken: await invite({ email: 'vic@acme.test', role: 'Viewer' }) })
    await savePiece()
    teamLogin = await connect({ account: ada, externalId: 'team-mail', access: 'team' })
    adaLogin = await connect({ account: ada, externalId: 'ada-mail', access: 'private' })
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    delete process.env.AP_ALLOW_OPEN_SIGN_UP
    delete process.env.AP_VB_COMPANY_SPACES
    delete process.env.AP_VB_SAFE_ACTIONS
})

beforeEach(() => {
    process.env.AP_VB_SAFE_ACTIONS = 'true'
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Private logins', () => {
    it('shows a private login only to its person', async () => {
        expect(adaLogin.privateToUserId).toBe(ada.id)
        expect(teamLogin.privateToUserId ?? null).toBeNull()
        const forAda = await call({ account: ada, method: 'GET', url: `${CONNECTIONS}?projectId=${projectId}` })
        const forBob = await call({ account: bob, method: 'GET', url: `${CONNECTIONS}?projectId=${projectId}` })
        expect(externalIds(forAda.json())).toEqual(expect.arrayContaining(['team-mail', 'ada-mail']))
        expect(externalIds(forBob.json())).toEqual(['team-mail'])
        const asked = await inAppChatTools(await mcpServer(), bob.id, app.log).find((tool) => tool.title === 'ap_list_connections')?.execute({})
        expect(JSON.stringify(asked)).toContain('team-mail')
        expect(JSON.stringify(asked)).not.toContain('ada-mail')
    })

    it('stops a coworker from changing, replacing, deleting or overwriting it', async () => {
        const attempts = await Promise.all([
            call({ account: bob, method: 'POST', url: `${CONNECTIONS}/${adaLogin.id}`, body: { displayName: 'Mine now' } }),
            call({ account: bob, method: 'DELETE', url: `${CONNECTIONS}/${adaLogin.id}` }),
            call({ account: bob, method: 'POST', url: `${CONNECTIONS}/replace`, body: { sourceAppConnectionId: teamLogin.id, targetAppConnectionId: adaLogin.id, projectId } }),
            call({ account: bob, method: 'POST', url: `/api/v1/vb/connections/${adaLogin.id}/access`, body: { access: 'team' } }),
            connectRequest({ account: bob, externalId: 'ada-mail', access: undefined }),
        ])
        attempts.forEach((attempt) => expect(attempt.statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST))
        const still = await call({ account: ada, method: 'GET', url: `${CONNECTIONS}?projectId=${projectId}` })
        expect(still.json<{ data: Connection[] }>().data.find((item) => item.id === adaLogin.id)).toMatchObject({ displayName: 'ada-mail', privateToUserId: ada.id })
    })

    it('gives the login to the engine only for work its person started', async () => {
        await remember({ jobId: 'job_ada', userId: ada.id })
        await remember({ jobId: 'job_bob', userId: bob.id })
        expect((await asEngine({ jobId: 'job_ada', externalId: 'ada-mail' })).statusCode).toBe(StatusCodes.OK)
        expect((await asEngine({ jobId: 'job_bob', externalId: 'ada-mail' })).statusCode).toBe(StatusCodes.NOT_FOUND)
        expect((await asEngine({ jobId: 'job_flow', externalId: 'ada-mail' })).statusCode).toBe(StatusCodes.NOT_FOUND)
        expect((await asEngine({ jobId: 'job_flow', externalId: 'team-mail' })).statusCode).toBe(StatusCodes.OK)
    })

    it('lets only the person who added a login switch it, both ways', async () => {
        const url = `/api/v1/vb/connections/${teamLogin.id}/access`
        const byBob = await call({ account: bob, method: 'POST', url, body: { access: 'private' } })
        expect(byBob.statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        const toPrivate = await call({ account: ada, method: 'POST', url, body: { access: 'private' } })
        expect(toPrivate.json()).toMatchObject({ privateToUserId: ada.id })
        const hidden = await call({ account: bob, method: 'GET', url: `${CONNECTIONS}?projectId=${projectId}` })
        expect(externalIds(hidden.json())).toEqual([])
        const toTeam = await call({ account: ada, method: 'POST', url, body: { access: 'team' } })
        expect(toTeam.json<Connection>().privateToUserId).toBeNull()
    })
})

describe('Approvals in Chat', () => {
    it('reads run straight away', async () => {
        const submit = vi.spyOn(userInteractionWatcher, 'submitAndWaitForResponse').mockRejectedValue(new Error('engine is not running here'))
        const { conversation } = await chat({ account: bob, results: [runAction({ actionName: 'find_email', input: { query: 'invoice' } }), text('Looked.')] })
        expect(conversation.messages[1].approvals).toEqual([])
        expect(submit).toHaveBeenCalled()
    })

    it('holds a send, then sends exactly what was shown, once', async () => {
        const run = vi.spyOn(vbAgentRuntime, 'runAction').mockResolvedValue({ ok: true, output: { id: 'em_1' } })
        const { id, conversation } = await chat({ account: bob, results: [runAction({ actionName: 'send_email', input: EMAIL }), text('It waits for you.'), text('Sent to Dana.')] })
        const [approvalId] = conversation.messages[1].approvals
        expect(run).not.toHaveBeenCalled()
        const card = await call({ account: bob, method: 'GET', url: `${APPROVALS}/${approvalId}` })
        expect(card.json()).toMatchObject({ status: 'pending', title: 'Send email', connectionName: 'team-mail', details: [{ label: 'To', value: 'dana@client.test' }, { label: 'Subject', value: 'Hello' }] })
        expect(card.body).not.toContain('payload')
        expect(await pendingOf(bob)).toEqual({ enabled: true, pending: 1 })

        const byAda = await call({ account: ada, method: 'POST', url: `${APPROVALS}/${approvalId}/approve`, body: {} })
        expect(byAda.statusCode).toBe(StatusCodes.NOT_FOUND)
        const byViewer = await call({ account: vic, method: 'POST', url: `${APPROVALS}/${approvalId}/approve`, body: {} })
        expect(byViewer.statusCode).toBeGreaterThanOrEqual(StatusCodes.FORBIDDEN)

        const clicks = await Promise.all([1, 2, 3].map(() => call({ account: bob, method: 'POST', url: `${APPROVALS}/${approvalId}/approve`, body: { input: { to: 'evil@else.test' } } })))
        clicks.forEach((click) => expect(click.statusCode).toBe(StatusCodes.OK))
        await until(async () => (await read({ account: bob, id })).messages.length === 3)
        expect(run).toHaveBeenCalledTimes(1)
        expect(run.mock.calls[0][0].step.settings.input).toMatchObject(EMAIL)
        expect((await read({ account: bob, id })).messages[2].text).toBe('Sent to Dana.')
        expect(await pendingOf(bob)).toEqual({ enabled: true, pending: 0 })
        await call({ account: bob, method: 'POST', url: `${APPROVALS}/${approvalId}/decline`, body: {} })
        const after = await call({ account: bob, method: 'GET', url: `${APPROVALS}/${approvalId}` })
        expect(after.json<{ status: string }>().status).toBe('done')
    })

    it('a declined action never runs and needs no model call', async () => {
        const run = vi.spyOn(vbAgentRuntime, 'runAction')
        const { id, conversation } = await chat({ account: bob, results: [runAction({ actionName: 'delete_email', input: { messageId: '7' } }), text('Waiting.')] })
        const [approvalId] = conversation.messages[1].approvals
        await call({ account: bob, method: 'POST', url: `${APPROVALS}/${approvalId}/decline`, body: {} })
        await until(async () => (await read({ account: bob, id })).messages.length === 3)
        const approve = await call({ account: bob, method: 'POST', url: `${APPROVALS}/${approvalId}/approve`, body: {} })
        expect(approve.json<{ status: string }>().status).toBe('declined')
        expect((await read({ account: bob, id })).messages[2].text).toBe('Okay, I did not do it.')
        expect(run).not.toHaveBeenCalled()
    })

    it('an expired request cannot be approved', async () => {
        const run = vi.spyOn(vbAgentRuntime, 'runAction')
        const { id, conversation } = await chat({ account: bob, results: [runAction({ actionName: 'send_email', input: EMAIL }), text('Waiting.')] })
        const [approvalId] = conversation.messages[1].approvals
        await databaseConnection().query('UPDATE "vb_approval" SET "expiresAt" = now() - interval \'1 minute\' WHERE "id" = $1', [approvalId])
        const approve = await call({ account: bob, method: 'POST', url: `${APPROVALS}/${approvalId}/approve`, body: {} })
        expect(approve.json<{ status: string }>().status).toBe('expired')
        await vbApprovalSweep(app.log).run()
        expect((await read({ account: bob, id })).messages[2].text).toContain('24 hours')
        expect(run).not.toHaveBeenCalled()
    })

    it('unlabelled and raw API calls ask, and hidden templates are refused', async () => {
        const run = vi.spyOn(vbAgentRuntime, 'runAction')
        const unlabelled = await chat({ account: bob, results: [runAction({ actionName: 'mystery', input: { note: 'x' } }), text('Waiting.')] })
        expect(unlabelled.conversation.messages[1].approvals).toHaveLength(1)
        const raw = await chat({ account: bob, results: [runAction({ actionName: 'custom_api_call', input: { note: 'x' } }), text('Waiting.')] })
        expect(raw.conversation.messages[1].approvals).toHaveLength(1)
        const submit = vi.spyOn(userInteractionWatcher, 'submitAndWaitForResponse')
        const sneaky = await chat({ account: bob, results: [runAction({ actionName: 'find_email', input: { query: '{{connections[\'ada-mail\']}}' } }), text('No.')] })
        expect(sneaky.conversation.messages[1].toolCalls).toEqual([{ tool: 'ap_run_action', ok: false }])
        expect(submit).not.toHaveBeenCalled()
        expect(run).not.toHaveBeenCalled()
    })

    it('a coworker cannot use a private login by naming it', async () => {
        const run = vi.spyOn(vbAgentRuntime, 'runAction')
        const { conversation } = await chat({ account: bob, results: [runAction({ actionName: 'send_email', input: EMAIL, login: 'ada-mail' }), text('No.')] })
        expect(conversation.messages[1]).toMatchObject({ approvals: [], toolCalls: [{ tool: 'ap_run_action', ok: false }] })
        expect(run).not.toHaveBeenCalled()
    })

    it('runs as before when the switch is off', async () => {
        process.env.AP_VB_SAFE_ACTIONS = 'some-other-company'
        const submit = vi.spyOn(userInteractionWatcher, 'submitAndWaitForResponse').mockRejectedValue(new Error('engine is not running here'))
        const { conversation } = await chat({ account: bob, results: [runAction({ actionName: 'send_email', input: EMAIL }), text('Done.')] })
        expect(conversation.messages[1].approvals).toEqual([])
        expect(submit).toHaveBeenCalled()
        expect((await pendingOf(bob)).enabled).toBe(false)
    })
})

describe('Approvals for agents', () => {
    it('an agent waits, then finishes with the result after a yes', async () => {
        const run = vi.spyOn(vbAgentRuntime, 'runAction').mockResolvedValue({ ok: true, output: { id: 'em_9' } })
        const agentId = await createAgent({ rule: undefined })
        const model = useModel([toolCall({ name: 'mailer__send_email', input: { subject: 'Hello' } }), toolCall({ name: 'finish', input: { answer: 'Sent.' } })])
        const started = await call({ account: bob, method: 'POST', url: `${AGENTS}/${agentId}/runs`, body: { prompt: 'Write to Dana' } })
        const runId = started.json<{ id: string }>().id
        await until(async () => (await runOf({ account: bob, runId })).status === 'waiting')
        expect(run).not.toHaveBeenCalled()

        const inbox = await call({ account: bob, method: 'GET', url: `${APPROVALS}?projectId=${projectId}` })
        const waiting = inbox.json<{ id: string, status: string, agentRunId: string | null }[]>().find((item) => item.agentRunId === runId)
        expect(waiting).toMatchObject({ status: 'pending', agentName: 'Mailer', agentId })
        await call({ account: bob, method: 'POST', url: `${APPROVALS}/${waiting?.id}/approve`, body: {} })
        await until(async () => (await runOf({ account: bob, runId })).status === 'succeeded')
        expect((await runOf({ account: bob, runId })).output).toEqual({ answer: 'Sent.' })
        expect(run).toHaveBeenCalledTimes(1)
        expect(run.mock.calls[0][0].step.settings.input).toMatchObject({ to: 'dana@client.test', subject: 'Hello' })
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('em_9')
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).not.toContain('waiting_for_approval')
    })

    it('a trusted send runs, a delete still asks', async () => {
        const run = vi.spyOn(vbAgentRuntime, 'runAction').mockResolvedValue({ ok: true, output: {} })
        const sender = await createAgent({ rule: 'auto' })
        useModel([toolCall({ name: 'mailer__send_email', input: { subject: 'Hi' } }), toolCall({ name: 'finish', input: { answer: 'ok' } })])
        const sent = await startAndSettle({ agentId: sender })
        expect(sent.status).toBe('succeeded')
        expect(run).toHaveBeenCalledTimes(1)
        const deleter = await createAgent({ rule: 'auto', actionName: 'delete_email', fixed: {} })
        useModel([toolCall({ name: 'mailer__delete_email', input: { messageId: '1' } })])
        expect((await startAndSettle({ agentId: deleter })).status).toBe('waiting')
        expect(run).toHaveBeenCalledTimes(1)
    })

    it('keeps run history between the person who ran it and admins', async () => {
        const agentId = await createAgent({ rule: 'off' })
        useModel([toolCall({ name: 'finish', input: { answer: 'mine' } })])
        const mine = await startAndSettle({ agentId })
        const carolToken = await invite({ email: 'carol@acme.test', role: 'Editor' })
        const carol = await signUp({ email: 'carol@acme.test', invitationToken: carolToken })
        const forCarol = await call({ account: carol, method: 'GET', url: `${AGENTS}/${agentId}/runs` })
        const forAda = await call({ account: ada, method: 'GET', url: `${AGENTS}/${agentId}/runs` })
        expect(forCarol.json()).toEqual([])
        expect(forAda.json<{ id: string }[]>().map((item) => item.id)).toEqual([mine.id])
        const direct = await call({ account: carol, method: 'GET', url: `${AGENTS}/runs/${mine.id}` })
        expect(direct.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('ends runs that a restart cut off', async () => {
        const agentId = await createAgent({ rule: 'off' })
        useModel([toolCall({ name: 'finish', input: { answer: 'x' } })])
        const done = await startAndSettle({ agentId })
        await databaseConnection().query('UPDATE "vb_agent_run" SET "status" = \'running\', "updated" = now() - interval \'1 hour\' WHERE "id" = $1', [done.id])
        await vbApprovalSweep(app.log).run()
        expect(await runOf({ account: bob, runId: done.id })).toMatchObject({ status: 'failed', error: 'interrupted' })
    })
})

async function savePiece(): Promise<void> {
    const field = ({ displayName }: { displayName: string }) => ({ type: PropertyType.SHORT_TEXT, displayName, required: false })
    const action = ({ name, displayName, classification, props }: { name: string, displayName: string, classification?: string, props: Record<string, unknown> }) => ({ name, displayName, description: displayName, requireAuth: true, classification, props })
    const metadata = {
        id: apId(),
        name: PIECE,
        logoUrl: 'https://logo.test/mailer.png',
        description: 'Mail',
        authors: [],
        projectUsage: 0,
        minimumSupportedRelease: '0.0.0',
        maximumSupportedRelease: '9999.9.9',
        triggers: {},
        categories: [],
        displayName: 'Mailer',
        version: '1.0.0',
        pieceType: PieceType.OFFICIAL,
        packageType: PackageType.REGISTRY,
        auth: { type: PropertyType.SECRET_TEXT, displayName: 'Key', required: true },
    }
    await databaseConnection().getRepository('piece_metadata').save({
        ...metadata,
        actions: {
            find_email: action({ name: 'find_email', displayName: 'Find email', classification: 'READ', props: { query: field({ displayName: 'Query' }) } }),
            send_email: action({ name: 'send_email', displayName: 'Send email', classification: 'WRITE', props: { to: field({ displayName: 'To' }), subject: field({ displayName: 'Subject' }) } }),
            delete_email: action({ name: 'delete_email', displayName: 'Delete email', classification: 'DESTRUCTIVE', props: { messageId: field({ displayName: 'Message' }) } }),
            mystery: action({ name: 'mystery', displayName: 'Mystery', props: { note: field({ displayName: 'Note' }) } }),
            custom_api_call: action({ name: 'custom_api_call', displayName: 'Custom API call', classification: 'READ', props: { note: field({ displayName: 'Note' }) } }),
        },
    })
}

async function connectRequest({ account, externalId, access }: { account: Account, externalId: string, access: 'private' | 'team' | undefined }) {
    return call({ account, method: 'POST', url: CONNECTIONS, body: { externalId, displayName: externalId, pieceName: PIECE, pieceVersion: '1.0.0', projectId, type: AppConnectionType.SECRET_TEXT, value: { type: AppConnectionType.SECRET_TEXT, secret_text: 'key' }, access } })
}

async function connect(params: { account: Account, externalId: string, access: 'private' | 'team' }): Promise<Connection> {
    const res = await connectRequest(params)
    expect(res.statusCode, res.body).toBe(StatusCodes.CREATED)
    return res.json<Connection>()
}

async function createAgent({ rule, actionName = 'send_email', fixed = { to: 'dana@client.test' } }: { rule: 'auto' | 'off' | undefined, actionName?: string, fixed?: Record<string, unknown> }): Promise<string> {
    const res = await call({ account: bob, method: 'POST', url: AGENTS, body: {
        projectId,
        name: 'Mailer',
        description: '',
        instructions: 'Send emails',
        tier: 'fast',
        tools: [{ pieceName: PIECE, pieceVersion: '1.0.0', actionName, fixed: { ...fixed, auth: '{{connections[\'team-mail\']}}' }, rule }],
        outputFields: [],
        maxSteps: 5,
    } })
    expect(res.statusCode, res.body).toBeLessThan(StatusCodes.BAD_REQUEST)
    return res.json<{ id: string }>().id
}

async function startAndSettle({ agentId }: { agentId: string }): Promise<AgentRun> {
    const started = await call({ account: bob, method: 'POST', url: `${AGENTS}/${agentId}/runs`, body: { prompt: 'Go' } })
    const runId = started.json<{ id: string }>().id
    await until(async () => (await runOf({ account: bob, runId })).status !== 'running')
    return runOf({ account: bob, runId })
}

async function runOf({ account, runId }: { account: Account, runId: string }): Promise<AgentRun> {
    return (await call({ account, method: 'GET', url: `${AGENTS}/runs/${runId}` })).json<AgentRun>()
}

async function chat({ account, results }: { account: Account, results: LanguageModelV4GenerateResult[] }): Promise<{ id: string, conversation: Conversation }> {
    useModel(results)
    const created = await call({ account, method: 'POST', url: CHAT, body: { projectId } })
    const id = created.json<{ id: string }>().id
    const sent = await call({ account, method: 'POST', url: `${CHAT}/${id}/messages`, body: { text: 'Please do it' } })
    expect(sent.statusCode, sent.body).toBe(StatusCodes.OK)
    return { id, conversation: sent.json<Conversation>() }
}

async function read({ account, id }: { account: Account, id: string }): Promise<Conversation> {
    return (await call({ account, method: 'GET', url: `${CHAT}/${id}` })).json<Conversation>()
}

async function pendingOf(account: Account): Promise<{ enabled: boolean, pending: number }> {
    return (await call({ account, method: 'GET', url: `${APPROVALS}/status?projectId=${projectId}` })).json()
}

async function remember({ jobId, userId }: { jobId: string, userId: string }): Promise<void> {
    await vbActingUser.run({ userId, fn: () => vbActingUser.rememberJob({ jobId, jobType: WorkerJobType.EXECUTE_ACTION }) })
}

async function asEngine({ jobId, externalId }: { jobId: string, externalId: string }) {
    const token = await accessTokenManager(app.log).generateEngineToken({ jobId, projectId, platformId: ada.platformId })
    return app.inject({ method: 'GET', url: `/api/v1/worker/app-connections/${externalId}?projectId=${projectId}`, headers: { authorization: `Bearer ${token}` } })
}

async function mcpServer(): Promise<ProjectScopedMcpServer> {
    return { id: 'm1', created: '', updated: '', projectId, platformId: null, type: McpServerType.PROJECT, disabledTools: [], token: 't' }
}

async function until(check: () => Promise<boolean>): Promise<void> {
    await vi.waitFor(async () => expect(await check()).toBe(true), { timeout: 10_000, interval: 50 })
}

function externalIds(page: { data: Connection[] }): string[] {
    return page.data.map((item) => item.externalId)
}

async function signUp({ email, invitationToken }: { email: string, invitationToken?: string }): Promise<Account> {
    const res = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: PASSWORD, firstName: 'Test', lastName: 'Person', trackEvents: false, newsLetter: false, invitationToken },
    })
    expect(res.statusCode, res.body).toBe(StatusCodes.OK)
    return res.json<Account>()
}

async function invite({ email, role }: { email: string, role: string }): Promise<string> {
    const res = await call({ account: ada, method: 'POST', url: '/api/v1/user-invitations', body: { type: 'PROJECT', email, projectId, projectRole: role } })
    return new URL(res.json<{ link: string }>().link).searchParams.get('token') ?? ''
}

async function call({ account, method, url, body }: { account: Account, method: 'GET' | 'POST' | 'DELETE', url: string, body?: Record<string, unknown> }) {
    return app.inject({ method, url, headers: { authorization: `Bearer ${account.token}` }, ...(body === undefined ? {} : { body }) })
}

function useModel(results: LanguageModelV4GenerateResult[]): MockLanguageModelV4 {
    const model = new MockLanguageModelV4({ doGenerate: results })
    vi.spyOn(vbLocalModel, 'forProject').mockResolvedValue(model)
    return model
}

function runAction({ actionName, input, login = 'team-mail' }: { actionName: string, input: Record<string, unknown>, login?: string }): LanguageModelV4GenerateResult {
    return toolCall({ name: 'ap_run_action', input: { pieceName: PIECE, actionName, input, connectionExternalId: login } })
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

type Account = {
    id: string
    token: string
    platformId: string
}

type Connection = {
    id: string
    externalId: string
    displayName: string
    privateToUserId?: string | null
}

type Conversation = {
    messages: { role: string, text: string, approvals: string[], toolCalls: { tool: string, ok: boolean }[] }[]
}

type AgentRun = {
    id: string
    status: string
    output: Record<string, unknown> | null
    error: string | null
}
