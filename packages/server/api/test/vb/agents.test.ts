import { execFileSync } from 'child_process'
import { existsSync } from 'fs'
import { createServer, Server } from 'http'
import { AddressInfo } from 'net'
import path from 'path'
import { apId } from '@activepieces/core-utils'
import { ActionBase, PropertyType } from '@activepieces/pieces-framework'
import { FlowRunStatus, PrincipalType, RunEnvironment } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import jwt from 'jsonwebtoken'
import { createVbInternalApi, VbInternalApi } from '../../scripts/vb-internal-api'
import { databaseConnection } from '../../src/app/database/database-connection'
import { agentTools } from '../../src/app/vb/agents/agent-tools'
import { vbAgentRuntime } from '../../src/app/vb/agents/agent.service'
import { callbackSignature } from '../../src/app/vb/agents/callback-signature'
import { setupTestEnvironment } from '../helpers/test-setup'

const INTERNAL_TOKEN = 'test-internal-token'
const TEST_JWT_SECRET = 'secret'
const OWNER_PERMISSIONS = ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
const SETUP_TIMEOUT_MS = 720_000
const PACK_TIMEOUT_MS = 600_000
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..')
const MANIFEST = path.join(REPO_ROOT, 'vb', 'piece-bundles', 'manifest.json')
const AGENTS = '/api/v1/vb/agents'
const EMAIL_PIECE = '@activepieces/piece-vb-email'
const EMAIL_TOOL = 'vb-email__send_email'
const APP_DATA_PIECE = '@activepieces/piece-vb-app-data'
const FIND_TOOL = 'vb-app-data__find_records'
const POLL_MS = 50
const POLL_ATTEMPTS = 100

let app: FastifyInstance
let vbServer: Server
let internalApi: VbInternalApi
let signUserToken: (wid: string) => Promise<string>

beforeAll(async () => {
    if (!existsSync(MANIFEST)) {
        execFileSync('bun', ['scripts/vb/pack-pieces.ts'], { cwd: REPO_ROOT, stdio: 'ignore', timeout: PACK_TIMEOUT_MS })
    }
    const { privateKey, publicKey } = await generateKeyPair('EdDSA', { extractable: true })
    const jwk = await exportJWK(publicKey)
    internalApi = createVbInternalApi({
        token: INTERNAL_TOKEN,
        plans: {},
        postToolCall: async ({ url, body, headers }) => {
            const res = await app.inject({ method: 'POST', url: new URL(url).pathname, payload: body, headers })
            return { status: res.statusCode, body: JSON.parse(res.body) }
        },
    })
    vbServer = createServer(async (req, res) => {
        if (await internalApi.handle({ req, res })) {
            return
        }
        res.writeHead(StatusCodes.OK, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ keys: [{ ...jwk, kid: 'test', alg: 'EdDSA' }] }))
    })
    await new Promise<void>((resolve) => vbServer.listen(0, '127.0.0.1', resolve))
    const address = vbServer.address()
    const port = typeof address === 'object' && address !== null ? (address satisfies AddressInfo).port : 0
    process.env.AP_VB_WEB_URL = `http://127.0.0.1:${port}`
    process.env.AP_VB_AGENT_URL = `http://127.0.0.1:${port}`
    process.env.AP_VB_INTERNAL_TOKEN = INTERNAL_TOKEN
    process.env.AP_SSRF_ALLOW_LIST = '127.0.0.1'
    signUserToken = async (wid) => new SignJWT({ wid, wname: `${wid} name`, email: `usr_${wid}@vb.test`, name: null, role: 'owner', per: OWNER_PERMISSIONS })
        .setProtectedHeader({ alg: 'EdDSA', kid: 'test' })
        .setSubject(`usr_${wid}`)
        .setIssuer('vb-web')
        .setAudience('vb-automations')
        .setIssuedAt()
        .setExpirationTime('10m')
        .sign(privateKey)
    app = await setupTestEnvironment({ fresh: true })
    const signUp = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email: 'admin@vb.test', password: 'Password1234!', firstName: 'Ada', lastName: 'Admin', trackEvents: false, newsLetter: false },
    })
    expect(signUp.statusCode).toBe(StatusCodes.OK)
}, SETUP_TIMEOUT_MS)

afterAll(async () => {
    await new Promise<void>((resolve) => vbServer.close(() => resolve()))
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Agent tool specs', () => {
    it('leave out fixed props and connection props', () => {
        const action: ActionBase = {
            name: 'send_message',
            displayName: 'Send message',
            description: 'Sends a message',
            requireAuth: true,
            props: {
                apiKey: { type: PropertyType.SECRET_TEXT, displayName: 'API key', required: true },
                channel: { type: PropertyType.SHORT_TEXT, displayName: 'Channel', required: true },
                text: { type: PropertyType.LONG_TEXT, displayName: 'Text', required: true },
                urgent: { type: PropertyType.CHECKBOX, displayName: 'Urgent', required: false },
                tone: { type: PropertyType.STATIC_DROPDOWN, displayName: 'Tone', required: false, options: { options: [{ label: 'Calm', value: 'calm' }, { label: 'Loud', value: 'loud' }] } },
                note: { type: PropertyType.MARKDOWN, displayName: 'Note', required: false, value: 'hi' },
            },
        }
        const tool = { pieceName: '@activepieces/piece-chat', pieceVersion: '1.0.0', actionName: 'send_message', fixed: { channel: '#ops', auth: '{{connections[\'chat\']}}' } }
        const spec = agentTools.buildSpec({ tool, action })
        expect(spec.name).toBe('chat__send_message')
        expect(spec.inputSchema).toMatchObject({ type: 'object', required: ['text'], additionalProperties: false })
        expect(Object.keys(spec.inputSchema.properties ?? {}).sort()).toEqual(['text', 'tone', 'urgent'])
        expect(spec.inputSchema).toMatchObject({ properties: { tone: { enum: ['calm', 'loud'] }, urgent: { type: 'boolean' } } })
        const merged = agentTools.mergeInput({ tool, action, input: { text: 'Hi', channel: '#general', apiKey: 'stolen' } })
        expect(merged).toEqual({ text: 'Hi', channel: '#ops', auth: '{{connections[\'chat\']}}' })
    })

    it('the censor hides secret keys', () => {
        expect(agentTools.censor({ id: 1, accessToken: 'abc', nested: { api_key: 'x', name: 'ok' } })).toEqual({ id: 1, accessToken: '[redacted]', nested: { api_key: '[redacted]', name: 'ok' } })
    })
})

describe('Agents', () => {
    it('a tool call with a bad signature is refused', async () => {
        const body = JSON.stringify({ runId: 'run_x', tool: EMAIL_TOOL, input: {} })
        const bad = callbackSignature.sign({ secret: 'wrong-secret', body, timestamp: Math.floor(Date.now() / 1000) })
        const refused = await app.inject({ method: 'POST', url: `${AGENTS}/tool-call`, payload: body, headers: { 'content-type': 'application/json', ...bad } })
        expect(refused.statusCode).toBe(StatusCodes.UNAUTHORIZED)
        const unsigned = await app.inject({ method: 'POST', url: `${AGENTS}/tool-call`, payload: body, headers: { 'content-type': 'application/json' } })
        expect(unsigned.statusCode).toBe(StatusCodes.UNAUTHORIZED)
        const good = callbackSignature.sign({ secret: INTERNAL_TOKEN, body, timestamp: Math.floor(Date.now() / 1000) })
        const accepted = await app.inject({ method: 'POST', url: `${AGENTS}/tool-call`, payload: body, headers: { 'content-type': 'application/json', ...good } })
        expect(accepted.statusCode).toBe(StatusCodes.OK)
        expect(JSON.parse(accepted.body)).toEqual({ ok: false, output: { error: 'run_not_running' } })
    })

    it('a chat run calls the piece with fixed values and saves a censored transcript', async () => {
        const workspace = await createWorkspace('ws_agent_a')
        const runAction = vi.spyOn(vbAgentRuntime, 'runAction').mockResolvedValue({ ok: true, output: { id: 'em_1', token: 'very-secret' } })
        const agent = await createAgent({ workspace, body: { name: 'Mailer', tools: [emailTool({ to: 'usr_ws_agent_a@vb.test' })] } })
        const run = await startChat({ workspace, agentId: agent.id, prompt: 'Say hi\ntool vb-email__send_email {"subject":"Hi","html":"Hello","to":"stranger@else.test"}\nset answer=Sent' })
        const done = await waitForRun({ workspace, runId: run.id })
        expect(done).toMatchObject({ status: 'succeeded', output: { answer: 'Sent' }, toolCalls: 1, source: 'chat' })
        expect(runAction).toHaveBeenCalledTimes(1)
        expect(runAction.mock.calls[0][0].step.settings).toMatchObject({ pieceName: EMAIL_PIECE, actionName: 'send_email', input: { subject: 'Hi', html: 'Hello', to: 'usr_ws_agent_a@vb.test' } })
        const toolStep = done.transcript.find((entry: { type: string }) => entry.type === 'tool_call')
        expect(toolStep).toMatchObject({ tool: EMAIL_TOOL, ok: true, output: { id: 'em_1', token: '[redacted]' } })
        expect(JSON.stringify(done.transcript)).not.toContain('very-secret')
        expect(internalApi.actions.ledger().filter((entry) => entry.workspaceId === 'ws_agent_a').map((entry) => entry.action)).toEqual(['agent.run.fast'])
    })

    it('email me the 3 newest leads makes two tool calls and keeps secrets out of the transcript', async () => {
        const workspace = await createWorkspace('ws_agent_leads')
        const runAction = vi.spyOn(vbAgentRuntime, 'runAction')
            .mockResolvedValueOnce({ ok: true, output: [{ id: 'rec_1', data: { name: 'Ana' } }, { id: 'rec_2', data: { name: 'Ben' } }, { id: 'rec_3', data: { name: 'Cy' } }] })
            .mockResolvedValueOnce({ ok: true, output: { id: 'em_2', apiKey: 'sk-very-secret' } })
        const agent = await createAgent({ workspace, body: { name: 'Lead mailer', tools: [findRecordsTool({ project: 'app_crm', entity: 'leads' }), emailTool({ to: 'usr_ws_agent_leads@vb.test' })] } })
        const run = await startChat({ workspace, agentId: agent.id, prompt: `Email me the 3 newest leads\ntool ${FIND_TOOL} {"limit":3}\ntool ${EMAIL_TOOL} {"subject":"3 newest leads","html":"Ana, Ben, Cy"}\nset answer=Sent` })
        const done = await waitForRun({ workspace, runId: run.id })
        expect(done).toMatchObject({ status: 'succeeded', toolCalls: 2 })
        expect(runAction).toHaveBeenCalledTimes(2)
        expect(runAction.mock.calls[0][0].step.settings).toMatchObject({ pieceName: APP_DATA_PIECE, actionName: 'find_records', input: { project: 'app_crm', entity: 'leads', limit: 3 } })
        expect(runAction.mock.calls[1][0].step.settings).toMatchObject({ pieceName: EMAIL_PIECE, actionName: 'send_email', input: { to: 'usr_ws_agent_leads@vb.test' } })
        const tools = done.transcript.filter((entry: { type: string }) => entry.type === 'tool_call').map((entry: { tool: string }) => entry.tool)
        expect(tools).toEqual([FIND_TOOL, EMAIL_TOOL])
        const transcript = JSON.stringify(done.transcript)
        expect(transcript).not.toContain('sk-very-secret')
        expect(transcript).not.toContain(INTERNAL_TOKEN)
    })

    it('stops at maxSteps with failed', async () => {
        const workspace = await createWorkspace('ws_agent_b')
        const runAction = vi.spyOn(vbAgentRuntime, 'runAction').mockResolvedValue({ ok: true, output: { id: 'em_2' } })
        const agent = await createAgent({ workspace, body: { name: 'Looper', maxSteps: 2, tools: [emailTool({})] } })
        const run = await startChat({ workspace, agentId: agent.id, prompt: '[loop]\ntool vb-email__send_email {"to":"a@b.co","subject":"s","html":"h"}' })
        const done = await waitForRun({ workspace, runId: run.id })
        expect(done).toMatchObject({ status: 'failed', error: 'max_steps_reached', toolCalls: 2 })
        expect(runAction).toHaveBeenCalledTimes(2)
    })

    it('a model error before any output refunds the credits', async () => {
        const workspace = await createWorkspace('ws_agent_c')
        internalApi.actions.setCredits({ workspaceId: 'ws_agent_c', credits: 10 })
        const agent = await createAgent({ workspace, body: { name: 'Broken' } })
        const run = await startChat({ workspace, agentId: agent.id, prompt: '[fail]' })
        const done = await waitForRun({ workspace, runId: run.id })
        expect(done).toMatchObject({ status: 'failed', error: 'ai_model_error' })
        expect(internalApi.actions.credits('ws_agent_c')).toBe(10)
    })

    it('the Free plan allows one agent', async () => {
        const workspace = await createWorkspace('ws_agent_d')
        await createAgent({ workspace, body: { name: 'First' } })
        const second = await app.inject({ method: 'POST', url: AGENTS, headers: auth(workspace), body: { projectId: workspace.projectId, name: 'Second' } })
        expect(second.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(JSON.parse(second.body)).toMatchObject({ params: { limitCode: 'automation_agent_limit', limit: 1 } })
    })

    it('another workspace cannot read the agent', async () => {
        const owner = await createWorkspace('ws_agent_e')
        const stranger = await createWorkspace('ws_agent_f')
        const agent = await createAgent({ workspace: owner, body: { name: 'Private' } })
        const res = await app.inject({ method: 'GET', url: `${AGENTS}/${agent.id}`, headers: auth(stranger) })
        expect([StatusCodes.FORBIDDEN, StatusCodes.NOT_FOUND]).toContain(res.statusCode)
        const list = await app.inject({ method: 'GET', url: `${AGENTS}?projectId=${owner.projectId}`, headers: auth(stranger) })
        expect(list.statusCode).not.toBe(StatusCodes.OK)
    })

    it('a flow run_agent step resumes its waitpoint with the output', async () => {
        const workspace = await createWorkspace('ws_agent_g')
        internalApi.setPlan({ workspaceId: 'ws_agent_g', plan: 'pro' })
        const resume = vi.spyOn(vbAgentRuntime, 'resume').mockResolvedValue()
        const agent = await createAgent({ workspace, body: { name: 'Triage', tier: 'smart', outputFields: [{ name: 'priority', description: 'low or high' }] } })
        const flowRunId = await createFlowRun(workspace)
        const started = await app.inject({
            method: 'POST',
            url: `${AGENTS}/engine/runs`,
            headers: { authorization: `Bearer ${workspace.engineToken}` },
            body: { agentId: agent.id, prompt: 'Triage this ticket\nset priority=high', flowRunId, waitpointId: 'wp_1' },
        })
        expect(started.statusCode).toBe(StatusCodes.CREATED)
        const done = await waitForRun({ workspace, runId: JSON.parse(started.body).id })
        expect(done).toMatchObject({ status: 'succeeded', source: 'flow', flowRunId, output: { priority: 'high' } })
        expect(resume).toHaveBeenCalledTimes(1)
        expect(resume.mock.calls[0][0]).toMatchObject({ flowRunId, waitpointId: 'wp_1', body: { status: 'succeeded', output: { priority: 'high' } } })
    })

    it('a flow from another project cannot start a run', async () => {
        const workspace = await createWorkspace('ws_agent_h')
        const other = await createWorkspace('ws_agent_i')
        const agent = await createAgent({ workspace, body: { name: 'Guarded' } })
        const otherRun = await createFlowRun(other)
        const res = await app.inject({
            method: 'POST',
            url: `${AGENTS}/engine/runs`,
            headers: { authorization: `Bearer ${workspace.engineToken}` },
            body: { agentId: agent.id, prompt: 'x', flowRunId: otherRun, waitpointId: 'wp_2' },
        })
        expect(res.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('the engine lists the project agents for the dropdown', async () => {
        const workspace = await createWorkspace('ws_agent_j')
        const agent = await createAgent({ workspace, body: { name: 'Picker', outputFields: [{ name: 'score' }] } })
        const res = await app.inject({ method: 'GET', url: `${AGENTS}/engine/agents`, headers: { authorization: `Bearer ${workspace.engineToken}` } })
        expect(JSON.parse(res.body)).toEqual([{ id: agent.id, name: 'Picker', outputFields: ['score'] }])
    })
})

function findRecordsTool(fixed: Record<string, unknown>): Record<string, unknown> {
    return { pieceName: APP_DATA_PIECE, pieceVersion: '0.1.0', actionName: 'find_records', fixed }
}

function emailTool(fixed: Record<string, unknown>): Record<string, unknown> {
    return { pieceName: EMAIL_PIECE, pieceVersion: '0.1.0', actionName: 'send_email', fixed }
}

async function createAgent({ workspace, body }: { workspace: Workspace, body: Record<string, unknown> }): Promise<{ id: string }> {
    const res = await app.inject({ method: 'POST', url: AGENTS, headers: auth(workspace), body: { projectId: workspace.projectId, ...body } })
    expect(res.statusCode).toBe(StatusCodes.CREATED)
    return JSON.parse(res.body)
}

async function startChat({ workspace, agentId, prompt }: { workspace: Workspace, agentId: string, prompt: string }): Promise<{ id: string }> {
    const res = await app.inject({ method: 'POST', url: `${AGENTS}/${agentId}/runs`, headers: auth(workspace), body: { prompt } })
    expect(res.statusCode).toBe(StatusCodes.CREATED)
    return JSON.parse(res.body)
}

async function waitForRun({ workspace, runId }: { workspace: Workspace, runId: string }): Promise<Record<string, unknown> & { transcript: { type: string }[] }> {
    const attempts = Array.from({ length: POLL_ATTEMPTS }, (_, index) => index)
    const found = await attempts.reduce<Promise<(Record<string, unknown> & { transcript: { type: string }[] }) | null>>(async (previous) => {
        const done = await previous
        if (done !== null) {
            return done
        }
        const res = await app.inject({ method: 'GET', url: `${AGENTS}/runs/${runId}`, headers: auth(workspace) })
        const run = JSON.parse(res.body)
        if (run.status !== 'running') {
            return run
        }
        await new Promise((resolve) => setTimeout(resolve, POLL_MS))
        return null
    }, Promise.resolve(null))
    if (found === null) {
        throw new Error(`run ${runId} did not finish`)
    }
    return found
}

async function createWorkspace(wid: string): Promise<Workspace> {
    const userToken = await signUserToken(wid)
    const res = await app.inject({ method: 'GET', url: '/api/v1/projects', headers: { authorization: `Bearer ${userToken}` } })
    expect(res.statusCode).toBe(StatusCodes.OK)
    const project = JSON.parse(res.body).data[0]
    const engineToken = jwt.sign({ type: PrincipalType.ENGINE, id: apId(), projectId: project.id, platform: { id: project.platformId } }, TEST_JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h', keyid: '1', issuer: 'activepieces' })
    return { wid, userToken, engineToken, projectId: project.id }
}

async function createFlowRun(workspace: Workspace): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/v1/flows', headers: auth(workspace), body: { displayName: 'Agent flow', projectId: workspace.projectId } })
    expect(res.statusCode).toBe(StatusCodes.CREATED)
    const flow = JSON.parse(res.body)
    const id = apId()
    await databaseConnection().getRepository('flow_run').save({
        id,
        projectId: workspace.projectId,
        flowId: flow.id,
        flowVersionId: flow.version.id,
        tags: [],
        failParentOnFailure: false,
        logsFileId: null,
        status: FlowRunStatus.PAUSED,
        startTime: new Date().toISOString(),
        environment: RunEnvironment.PRODUCTION,
    })
    return id
}

function auth(workspace: Workspace): Record<string, string> {
    return { authorization: `Bearer ${workspace.userToken}` }
}

type Workspace = {
    wid: string
    userToken: string
    engineToken: string
    projectId: string
}
