import { createServer, Server } from 'http'
import { AddressInfo } from 'net'
import { apId } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import jwt from 'jsonwebtoken'
import { createVbInternalApi, VbInternalApi } from '../../scripts/vb-internal-api'
import { databaseConnection } from '../../src/app/database/database-connection'
import { setupTestEnvironment } from '../helpers/test-setup'

const INTERNAL_TOKEN = 'test-internal-token'
const TEST_JWT_SECRET = 'secret'
const OWNER_PERMISSIONS = ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
const SETUP_TIMEOUT_MS = 120_000
const PROXY = '/api/v1/vb/automations'

let app: FastifyInstance
let vbServer: Server
let internalApi: VbInternalApi
let signUserToken: (wid: string) => Promise<string>

beforeAll(async () => {
    const { privateKey, publicKey } = await generateKeyPair('EdDSA', { extractable: true })
    const jwk = await exportJWK(publicKey)
    internalApi = createVbInternalApi({ token: INTERNAL_TOKEN, plans: {} })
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

describe('VirtuosoBuild piece proxy', () => {
    it('registers a trigger for the engine project and pins the webhook URL to that flow', async () => {
        const workspace = await createWorkspace('ws_proxy_a')
        const flowId = await createFlow(workspace)
        const res = await call({ workspace, method: 'POST', path: 'triggers', body: { kind: 'record.created', projectId: 'app_crm', entity: 'customers', flowId, webhookUrl: 'https://attacker.example/hook' } })
        expect(res.statusCode).toBe(StatusCodes.CREATED)
        expect(Object.keys(JSON.parse(res.body)).sort()).toEqual(['id', 'secret'])
        const subscription = internalApi.data.subscriptions().find((sub) => sub.flowId === flowId)
        expect(subscription?.workspaceId).toBe('ws_proxy_a')
        expect(subscription?.webhookUrl.endsWith(`/v1/webhooks/${flowId}`)).toBe(true)
        expect(subscription?.webhookUrl.startsWith('https://attacker.example')).toBe(false)
    })

    it('refuses a flow from another project', async () => {
        const first = await createWorkspace('ws_proxy_b')
        const second = await createWorkspace('ws_proxy_c')
        const otherFlow = await createFlow(second)
        const trigger = await call({ workspace: first, method: 'POST', path: 'triggers', body: { kind: 'order.paid', flowId: otherFlow, webhookUrl: 'x' } })
        expect(trigger.statusCode).toBe(StatusCodes.FORBIDDEN)
        const write = await call({ workspace: first, method: 'POST', path: 'projects/app_crm/entities/customers/records', body: { data: { name: 'Mallory' }, causedByFlowId: otherFlow } })
        expect(write.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('writes records into the engine project workspace with causedByFlowId', async () => {
        const workspace = await createWorkspace('ws_proxy_d')
        const flowId = await createFlow(workspace)
        const created = await call({ workspace, method: 'POST', path: 'projects/app_crm/entities/customers/records', body: { data: { name: 'Grace' }, causedByFlowId: flowId } })
        expect(created.statusCode).toBe(StatusCodes.CREATED)
        const record = internalApi.data.records().find((row) => row.id === JSON.parse(created.body).id)
        expect(record).toMatchObject({ workspaceId: 'ws_proxy_d', causedByFlowId: flowId, data: { name: 'Grace' } })
        const found = await call({ workspace, method: 'GET', path: 'projects/app_crm/entities/customers/records?field=name&value=Grace' })
        expect(JSON.parse(found.body).data).toHaveLength(1)
        const elsewhere = await createWorkspace('ws_proxy_e')
        const hidden = await call({ workspace: elsewhere, method: 'GET', path: `projects/app_crm/entities/customers/records/${record?.id}` })
        expect(hidden.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('only forwards listed routes', async () => {
        const workspace = await createWorkspace('ws_proxy_f')
        const unlisted = await call({ workspace, method: 'GET', path: 'entitlements' })
        expect(unlisted.statusCode).toBe(StatusCodes.NOT_FOUND)
        const wrongMethod = await call({ workspace, method: 'DELETE', path: 'projects' })
        expect(wrongMethod.statusCode).toBe(StatusCodes.NOT_FOUND)
        const dotSegment = await call({ workspace, method: 'GET', path: 'orders/%2E%2E' })
        expect(dotSegment.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('needs an engine token', async () => {
        const workspace = await createWorkspace('ws_proxy_g')
        const res = await app.inject({ method: 'GET', url: `${PROXY}/projects?kind=app`, headers: { authorization: `Bearer ${workspace.userToken}` } })
        expect(res.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('says the project is not connected when it has no workspace', async () => {
        const workspace = await createWorkspace('ws_proxy_h')
        await databaseConnection().getRepository('project').update({ id: workspace.projectId }, { externalId: null })
        const res = await call({ workspace, method: 'GET', path: 'samples?kind=order.paid' })
        expect(res.statusCode).toBe(StatusCodes.SERVICE_UNAVAILABLE)
        expect(JSON.parse(res.body)).toEqual({ code: 'vb_not_connected' })
    })
})

describe('VirtuosoBuild email, social and AI through the proxy', () => {
    it('generate charges 1 credit and returns text', async () => {
        const workspace = await createWorkspace('ws_ai_a')
        const flowId = await createFlow(workspace)
        internalApi.actions.setCredits({ workspaceId: 'ws_ai_a', credits: 5 })
        const res = await call({ workspace, method: 'POST', path: 'ai/generate', body: { prompt: 'a welcome note', tier: 'fast', causedByFlowId: flowId } })
        expect(res.statusCode).toBe(StatusCodes.OK)
        expect(JSON.parse(res.body)).toMatchObject({ text: 'Draft: a welcome note', creditsUsed: 1, creditsLeft: 4 })
        expect(internalApi.actions.credits('ws_ai_a')).toBe(4)
    })

    it('a model error refunds the credit', async () => {
        const workspace = await createWorkspace('ws_ai_b')
        const flowId = await createFlow(workspace)
        internalApi.actions.setCredits({ workspaceId: 'ws_ai_b', credits: 5 })
        const res = await call({ workspace, method: 'POST', path: 'ai/generate', body: { prompt: '[fail]', tier: 'fast', causedByFlowId: flowId } })
        expect(res.statusCode).toBe(StatusCodes.BAD_GATEWAY)
        expect(JSON.parse(res.body)).toMatchObject({ code: 'ai_model_error' })
        expect(internalApi.actions.credits('ws_ai_b')).toBe(5)
        expect(internalApi.actions.ledger().filter((entry) => entry.workspaceId === 'ws_ai_b').map((entry) => entry.delta)).toEqual([-1, 1])
    })

    it('out of credits and the smart model on Free answer 402', async () => {
        const workspace = await createWorkspace('ws_ai_c')
        internalApi.actions.setCredits({ workspaceId: 'ws_ai_c', credits: 0 })
        const empty = await call({ workspace, method: 'POST', path: 'ai/classify', body: { text: 'refund please', categories: ['sales', 'refund'], tier: 'fast' } })
        expect(empty.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(JSON.parse(empty.body)).toMatchObject({ code: 'insufficient_credits' })
        internalApi.actions.setCredits({ workspaceId: 'ws_ai_c', credits: 3 })
        const smart = await call({ workspace, method: 'POST', path: 'ai/extract', body: { text: 'email: a@b.co', fields: [{ name: 'email' }], tier: 'smart' } })
        expect(smart.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(JSON.parse(smart.body)).toMatchObject({ code: 'ai_tier_locked' })
        expect(internalApi.actions.credits('ws_ai_c')).toBe(3)
    })

    it('an email to a stranger is refused with recipient_not_allowed', async () => {
        const workspace = await createWorkspace('ws_mail_a')
        const stranger = await call({ workspace, method: 'POST', path: 'email/send', body: { to: 'stranger@else.test', subject: 'Hi', html: 'x' } })
        expect(stranger.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(JSON.parse(stranger.body)).toMatchObject({ code: 'recipient_not_allowed' })
        const owner = await call({ workspace, method: 'POST', path: 'email/send', body: { to: 'usr_ws_mail_a@vb.test', subject: 'Hi', html: 'x' } })
        expect(owner.statusCode).toBe(StatusCodes.OK)
        internalApi.actions.setEmailList({ workspaceId: 'ws_mail_a', addresses: ['team@acme.test'] })
        const listed = await call({ workspace, method: 'POST', path: 'email/send', body: { to: 'Team@acme.test', subject: 'Hi', html: 'x' } })
        expect(listed.statusCode).toBe(StatusCodes.OK)
        expect(internalApi.actions.sentEmails().filter((email) => email.workspaceId === 'ws_mail_a')).toHaveLength(2)
    })

    it('draft_post is always saved as a draft', async () => {
        const workspace = await createWorkspace('ws_social_a')
        const res = await call({ workspace, method: 'POST', path: 'social/drafts', body: { text: 'Launch day', channels: ['ch_linkedin'], status: 'published' } })
        expect(res.statusCode).toBe(StatusCodes.CREATED)
        const draft = internalApi.actions.drafts().find((row) => row.workspaceId === 'ws_social_a')
        expect(draft).toMatchObject({ status: 'draft', requestedStatus: 'draft' })
    })
})

async function createWorkspace(wid: string): Promise<Workspace> {
    const userToken = await signUserToken(wid)
    const res = await app.inject({ method: 'GET', url: '/api/v1/projects', headers: { authorization: `Bearer ${userToken}` } })
    expect(res.statusCode).toBe(StatusCodes.OK)
    const project = JSON.parse(res.body).data[0]
    const engineToken = jwt.sign({ type: PrincipalType.ENGINE, id: apId(), projectId: project.id, platform: { id: project.platformId } }, TEST_JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h', keyid: '1', issuer: 'activepieces' })
    return { wid, userToken, engineToken, projectId: project.id }
}

async function createFlow(workspace: Workspace): Promise<string> {
    const res = await app.inject({
        method: 'POST',
        url: '/api/v1/flows',
        headers: { authorization: `Bearer ${workspace.userToken}` },
        body: { displayName: 'Proxy flow', projectId: workspace.projectId },
    })
    expect(res.statusCode).toBe(StatusCodes.CREATED)
    return JSON.parse(res.body).id
}

async function call({ workspace, method, path, body }: { workspace: Workspace, method: 'GET' | 'POST' | 'DELETE', path: string, body?: Record<string, unknown> }): Promise<{ statusCode: number, body: string }> {
    const res = await app.inject({ method, url: `${PROXY}/${path}`, headers: { authorization: `Bearer ${workspace.engineToken}` }, ...(body === undefined ? {} : { body }) })
    return { statusCode: res.statusCode, body: res.body }
}

type Workspace = {
    wid: string
    userToken: string
    engineToken: string
    projectId: string
}
