import { createServer, Server } from 'http'
import { AddressInfo } from 'net'
import { apId } from '@activepieces/core-utils'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { io as connectSocket, Socket } from 'socket.io-client'
import { databaseConnection } from '../../src/app/database/database-connection'
import { setupTestEnvironment } from '../helpers/test-setup'

const OWNER_PERMISSIONS = ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
const EDITOR_PERMISSIONS = ['automations:read', 'automations:write']
const B_MARK = 'zzbsecret'
const SETUP_TIMEOUT_MS = 120_000
const SWEEP_TIMEOUT_MS = 600_000
const MIN_ROUTE_COUNT = 50
const SOCKET_QUIET_MS = 500
const TREE_INDENT = 4
const DISCONNECT_POLLS = 30
const DISCONNECT_POLL_MS = 100

let app: FastifyInstance
let jwksServer: Server
let signToken: (claims: TokenClaims) => Promise<string>
let workspaceA: Workspace
let workspaceB: Workspace

beforeAll(async () => {
    const { privateKey, publicKey } = await generateKeyPair('EdDSA', { extractable: true })
    const jwk = await exportJWK(publicKey)
    jwksServer = createServer((_req, res) => {
        res.writeHead(StatusCodes.OK, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ keys: [{ ...jwk, kid: 'test', alg: 'EdDSA' }] }))
    })
    await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve))
    const { port } = addressOf(jwksServer)
    process.env.AP_VB_LIBRARY = 'true'
    process.env.AP_VB_NOTION = 'true'
    process.env.AP_VB_GITHUB = 'true'
    process.env.AP_VB_CONFLUENCE = 'true'
    process.env.AP_VB_SLACK = 'true'
    process.env.AP_VB_SHARED_CHATS = 'true'
    process.env.AP_VB_PAID_PLANS = 'true'
    process.env.AP_VB_SAFE_ACTIONS = 'true'
    process.env.AP_VB_JWKS_URL = `http://127.0.0.1:${port}/jwks.json`
    signToken = async ({ sub, wid, wname, email, role, per }) => new SignJWT({ wid, wname, email, name: null, role, per })
        .setProtectedHeader({ alg: 'EdDSA', kid: 'test' })
        .setSubject(sub)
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

    workspaceA = await createWorkspace({ key: 'a', label: 'zzaplain' })
    workspaceB = await createWorkspace({ key: 'b', label: B_MARK })
}, SETUP_TIMEOUT_MS)

afterAll(async () => {
    await new Promise<void>((resolve) => jwksServer.close(() => resolve()))
})

describe('VirtuosoBuild workspace isolation', () => {
    it('each token sees only its own project', async () => {
        const res = await call({ token: workspaceA.token, method: 'GET', url: '/api/v1/projects' })
        expect(res.statusCode).toBe(StatusCodes.OK)
        expect(res.body).toContain(workspaceA.projectId)
        expect(res.body).not.toContain(workspaceB.projectId)
    })

    it('a user in two workspaces is held to the workspace in the token', async () => {
        const token = await signToken({ sub: 'usr_b', wid: 'ws_a2', wname: 'zzaplain second', email: 'b@vb.test', role: 'owner', per: OWNER_PERMISSIONS })
        const list = await call({ token, method: 'GET', url: '/api/v1/projects' })
        expect(list.statusCode).toBe(StatusCodes.OK)
        expect(list.body).not.toContain(workspaceB.projectId)
        const flow = await call({ token, method: 'GET', url: `/api/v1/flows/${workspaceB.flowId}` })
        expect(flow.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('workspace B ids sent to every route by a member of both workspaces never return workspace B data', async () => {
        const routes = listRoutes(app).filter((route) => !SKIPPED_PREFIXES.some((prefix) => route.url.startsWith(prefix)))
        expect(routes.length).toBeGreaterThan(MIN_ROUTE_COUNT)
        const bIds = [workspaceB.projectId, workspaceB.flowId, workspaceB.flowVersionId, workspaceB.tableId, workspaceB.folderId, workspaceB.connectionId, workspaceB.runId, workspaceB.chatId, ...workspaceB.libraryIds]
        expect(routes.filter((route) => route.url.startsWith('/api/v1/vb/library')).length).toBeGreaterThan(10)
        const memberOfBoth = await signToken({ sub: 'usr_b', wid: 'ws_a2', wname: 'zzaplain second', email: 'b@vb.test', role: 'owner', per: OWNER_PERMISSIONS })
        const leaks: string[] = []
        for (const route of routes) {
            for (const id of bIds) {
                const url = route.url.replace(/:[A-Za-z]+/g, id)
                const query = `projectId=${workspaceB.projectId}&flowId=${workspaceB.flowId}&tableId=${workspaceB.tableId}&folderId=${workspaceB.folderId}&limit=${MIN_ROUTE_COUNT}`
                const res = await call({
                    token: memberOfBoth,
                    method: route.method,
                    url: `${url}?${query}`,
                    body: route.method === 'GET' ? undefined : { projectId: workspaceB.projectId, flowId: workspaceB.flowId, tableId: workspaceB.tableId, id },
                })
                if (res.statusCode >= StatusCodes.OK && res.statusCode < StatusCodes.MULTIPLE_CHOICES && res.body.includes(B_MARK)) {
                    leaks.push(`${route.method} ${route.url} with ${id} -> ${res.statusCode}`)
                }
            }
        }
        expect(leaks).toEqual([])
        const own = await call({ token: workspaceB.token, method: 'GET', url: `/api/v1/vb/library/sources?projectId=${workspaceB.projectId}` })
        expect(own.body).toContain(`${B_MARK} handbook`)
        const ownChat = await call({ token: workspaceB.token, method: 'GET', url: `/api/v1/vb/chat/conversations/${workspaceB.chatId}` })
        expect(ownChat.body).toContain(`${B_MARK} question`)
    }, SWEEP_TIMEOUT_MS)

    it('reading another project by id gives 404', async () => {
        const urls = [
            `/api/v1/flows/${workspaceB.flowId}`,
            `/api/v1/tables/${workspaceB.tableId}`,
            `/api/v1/folders/${workspaceB.folderId}`,
            `/api/v1/flow-runs/${workspaceB.runId}`,
            `/api/v1/projects/${workspaceB.projectId}`,
            `/api/v1/flows?projectId=${workspaceB.projectId}`,
        ]
        for (const url of urls) {
            const res = await call({ token: workspaceA.token, method: 'GET', url })
            expect({ url, status: res.statusCode }).toEqual({ url, status: StatusCodes.NOT_FOUND })
        }
    })

    it('lists members of the token project only', async () => {
        const own = await call({ token: workspaceA.token, method: 'GET', url: `/api/v1/project-members?projectId=${workspaceA.projectId}` })
        expect(own.statusCode).toBe(StatusCodes.OK)
        const members: { userId: string, user: { email: string }, projectRole: { name: string } }[] = JSON.parse(own.body).data
        expect(members.map((member) => member.user.email)).toContain('a@vb.test')
        expect(members.find((member) => member.user.email === 'a@vb.test')?.projectRole.name).toBe('Admin')
        const other = await call({ token: workspaceA.token, method: 'GET', url: `/api/v1/project-members?projectId=${workspaceB.projectId}` })
        expect(other.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('a token without automations:publish cannot publish, enable or delete', async () => {
        const token = await signToken({ sub: 'usr_a_editor', wid: 'ws_a', wname: 'zzaplain workspace', email: 'a-editor@vb.test', role: 'editor', per: EDITOR_PERMISSIONS })
        const publish = await call({ token, method: 'POST', url: `/api/v1/flows/${workspaceA.flowId}`, body: { type: 'LOCK_AND_PUBLISH', request: {} } })
        expect(publish.statusCode).toBe(StatusCodes.FORBIDDEN)
        const enable = await call({ token, method: 'POST', url: `/api/v1/flows/${workspaceA.flowId}`, body: { type: 'CHANGE_STATUS', request: { status: 'ENABLED' } } })
        expect(enable.statusCode).toBe(StatusCodes.FORBIDDEN)
        const remove = await call({ token, method: 'DELETE', url: `/api/v1/folders/${workspaceA.folderId}` })
        expect(remove.statusCode).toBe(StatusCodes.FORBIDDEN)
        const read = await call({ token, method: 'GET', url: `/api/v1/flows/${workspaceA.flowId}` })
        expect(read.statusCode).toBe(StatusCodes.OK)
    })

    it('a token without workspace:admin cannot change project settings', async () => {
        const token = await signToken({ sub: 'usr_a_editor', wid: 'ws_a', wname: 'zzaplain workspace', email: 'a-editor@vb.test', role: 'editor', per: EDITOR_PERMISSIONS })
        const res = await call({ token, method: 'POST', url: `/api/v1/projects/${workspaceA.projectId}`, body: { displayName: 'renamed' } })
        expect(res.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('sockets join only the project in the token', async () => {
        await app.listen({ port: 0, host: '127.0.0.1' })
        const { port } = addressOf(app.server)
        const refused = await openSocket({ port, token: workspaceA.token, projectId: workspaceB.projectId })
        expect(await disconnectsSoon(refused)).toBe(true)

        const own = await openSocket({ port, token: workspaceA.token, projectId: workspaceA.projectId })
        const received: unknown[] = []
        own.onAny((...args: unknown[]) => received.push(args))
        app.io.to(workspaceB.projectId).emit('RUN_PROGRESS', { runId: workspaceB.runId })
        await sleep(SOCKET_QUIET_MS)
        expect(received).toEqual([])
        expect(own.connected).toBe(true)
        own.disconnect()
    })
})

async function createWorkspace({ key, label }: { key: string, label: string }): Promise<Workspace> {
    const token = await signToken({ sub: `usr_${key}`, wid: `ws_${key}`, wname: `${label} workspace`, email: `${key}@vb.test`, role: 'owner', per: OWNER_PERMISSIONS })
    const projects = await call({ token, method: 'GET', url: '/api/v1/projects' })
    expect(projects.statusCode).toBe(StatusCodes.OK)
    const projectId: string = JSON.parse(projects.body).data[0].id

    const flow = await call({ token, method: 'POST', url: '/api/v1/flows', body: { displayName: `${label} flow`, projectId } })
    expect(flow.statusCode).toBe(StatusCodes.CREATED)
    const flowBody = JSON.parse(flow.body)

    const folder = await call({ token, method: 'POST', url: '/api/v1/folders', body: { displayName: `${label} folder`, projectId } })
    expect(folder.statusCode).toBe(StatusCodes.OK)

    const table = await call({ token, method: 'POST', url: '/api/v1/tables', body: { name: `${label} table`, projectId } })
    expect(table.statusCode).toBe(StatusCodes.OK)

    const platformId: string = JSON.parse(projects.body).data[0].platformId
    const connectionId = apId()
    await databaseConnection().getRepository('app_connection').save({
        id: connectionId,
        displayName: `${label} connection`,
        externalId: `${label}-connection`,
        type: 'SECRET_TEXT',
        status: 'ACTIVE',
        platformId,
        pieceName: '@activepieces/piece-webhook',
        pieceVersion: '0.1.0',
        projectIds: [projectId],
        scope: 'PROJECT',
        value: { iv: 'x', data: 'x' },
    })
    const runId = apId()
    await databaseConnection().getRepository('flow_run').save({
        id: runId,
        projectId,
        flowId: flowBody.id,
        flowVersionId: flowBody.version.id,
        environment: 'PRODUCTION',
        status: 'SUCCEEDED',
        startTime: new Date().toISOString(),
        finishTime: new Date().toISOString(),
    })
    const libraryIds = await addKnowledge({ platformId, projectId, label })
    const chatId = await addChat({ token, projectId, label })
    return {
        token,
        projectId,
        chatId,
        libraryIds,
        flowId: flowBody.id,
        flowVersionId: flowBody.version.id,
        folderId: JSON.parse(folder.body).id,
        tableId: JSON.parse(table.body).id,
        connectionId,
        runId,
    }
}

async function addChat({ token, projectId, label }: { token: string, projectId: string, label: string }): Promise<string> {
    const created = await call({ token, method: 'POST', url: '/api/v1/vb/chat/conversations', body: { projectId } })
    expect(created.statusCode).toBe(StatusCodes.CREATED)
    const id: string = JSON.parse(created.body).id
    const sent = await call({ token, method: 'POST', url: `/api/v1/vb/chat/conversations/${id}/messages`, body: { text: `${label} question`, wantsAnswer: false } })
    expect(sent.statusCode).toBe(StatusCodes.OK)
    return id
}

async function addKnowledge({ platformId, projectId, label }: { platformId: string, projectId: string, label: string }): Promise<string[]> {
    const [sourceId, documentId, pieceId] = [apId(), apId(), apId()]
    await databaseConnection().getRepository('vb_source').save({
        id: sourceId, platformId, projectId, kind: 'files', name: `${label} handbook`, scope: 'team', refresh: 'never', status: 'ready', pagesFound: 1, pagesRead: 1,
    })
    await databaseConnection().getRepository('vb_document').save({
        id: documentId, platformId, projectId, sourceId, title: `${label} handbook`, status: 'ready', text: `${label} salary table`,
    })
    await databaseConnection().getRepository('vb_piece').save({
        id: pieceId, platformId, projectId, sourceId, documentId, position: 0, heading: `${label} handbook`, content: `${label} salary table`, hash: pieceId,
    })
    const [notionSourceId, notionLoginId] = [apId(), apId()]
    await databaseConnection().getRepository('vb_source').save({
        id: notionSourceId, platformId, projectId, kind: 'notion', name: `${label} pages`, scope: 'team', refresh: 'daily', status: 'ready', pagesFound: 0, pagesRead: 0,
    })
    await databaseConnection().getRepository('vb_notion_login').save({
        id: notionLoginId, platformId, projectId, sourceId: notionSourceId, userId: apId(), clientId: 'app', botId: label, workspaceId: label, workspaceName: `${label} workspace`, tokens: { iv: '', data: '' }, roots: [],
    })
    const [githubSourceId, githubLoginId] = [apId(), apId()]
    await databaseConnection().getRepository('vb_source').save({
        id: githubSourceId, platformId, projectId, kind: 'github', name: `${label} repository`, scope: 'team', refresh: 'daily', status: 'ready', pagesFound: 0, pagesRead: 0,
    })
    await databaseConnection().getRepository('vb_library_login').save({
        id: githubLoginId, platformId, projectId, sourceId: githubSourceId, userId: apId(), kind: 'github', clientId: 'app', accountName: `${label} account`, tokens: null, lookedAt: null,
        places: [{ id: apId(), title: `${label} repository`, groupId: '1', groupName: label, url: 'https://github.com/x/y', isPrivate: true }],
    })
    const slackWorkspaceId = apId()
    await databaseConnection().getRepository('vb_slack_workspace').save({
        id: slackWorkspaceId, platformId, projectId, connectedByUserId: apId(), clientId: 'app', slackTeamId: label, slackTeamName: `${label} workspace`, botUserId: 'UBOT', tokens: { iv: '', data: '' },
    })
    return [sourceId, documentId, pieceId, notionSourceId, notionLoginId, githubSourceId, githubLoginId, slackWorkspaceId]
}

async function call({ token, method, url, body }: CallParams): Promise<{ statusCode: number, body: string }> {
    const res = await app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${token}` },
        ...(body === undefined ? {} : { body }),
    })
    return { statusCode: res.statusCode, body: res.body }
}

function listRoutes(instance: FastifyInstance): Route[] {
    const lines = instance.printRoutes({ commonPrefix: false }).split('\n')
    const stack: string[] = []
    const routes: Route[] = []
    for (const line of lines) {
        const match = /^([│ ]*)[├└]── (\S+)(?: \(([^)]*)\))?/.exec(line)
        if (match === null) {
            continue
        }
        const depth = match[1].length / TREE_INDENT
        stack.length = depth
        const segment = match[2].split('|')[0]
        stack.push(segment)
        const methods = (match[3] ?? '').split(',').map((m) => m.trim()).filter((m) => ROUTE_METHODS.includes(m))
        for (const method of methods) {
            routes.push({ method, url: stack.join('') })
        }
    }
    return routes
}

async function openSocket({ port, token, projectId }: { port: number, token: string, projectId: string }): Promise<Socket> {
    const socket = connectSocket(`http://127.0.0.1:${port}`, {
        path: '/api/socket.io',
        transports: ['websocket'],
        auth: { token, projectId },
        reconnection: false,
    })
    await new Promise<void>((resolve) => {
        socket.once('connect', () => resolve())
        socket.once('connect_error', () => resolve())
    })
    return socket
}

async function disconnectsSoon(socket: Socket): Promise<boolean> {
    for (let i = 0; i < DISCONNECT_POLLS; i++) {
        if (!socket.connected) {
            return true
        }
        await sleep(DISCONNECT_POLL_MS)
    }
    return false
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

function addressOf(server: Server): AddressInfo {
    const address = server.address()
    if (address === null || typeof address === 'string') {
        throw new Error('server has no port')
    }
    return address
}

const ROUTE_METHODS = ['GET', 'POST', 'DELETE']

const SKIPPED_PREFIXES = [
    '/api/v1/webhooks',
    '/api/v1/human-input',
    '/api/v1/flow-runs/:id/requests',
    '/api/v1/flow-runs/:id/waitpoints',
    '/api/v1/flow-runs/:id/signals',
    '/api/v1/authentication',
    '/api/v1/mcp',
    '/api/socket.io',
    '/api/ui',
    '/ui',
    '/api/v1/docs',
    '/ingest',
]

type Workspace = {
    token: string
    projectId: string
    flowId: string
    flowVersionId: string
    folderId: string
    tableId: string
    connectionId: string
    runId: string
    chatId: string
    libraryIds: string[]
}

type TokenClaims = {
    sub: string
    wid: string
    wname: string
    email: string
    role: 'owner' | 'editor'
    per: string[]
}

type CallParams = {
    token: string
    method: string
    url: string
    body?: Record<string, unknown>
}

type Route = {
    method: string
    url: string
}
