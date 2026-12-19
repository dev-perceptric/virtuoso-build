import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { createServer, IncomingMessage, ServerResponse } from 'http'
import path from 'path'
import { StatusCodes } from 'http-status-codes'
import { exportJWK, generateKeyPair, importJWK, JWK, SignJWT } from 'jose'
import { createVbInternalApi, PLAN_IDS, PlanId } from './vb-internal-api'

const PORT = Number(process.env.VB_DEV_ISSUER_PORT ?? '4300')
const AUTOMATIONS_ORIGINS = (process.env.VB_DEV_AUTOMATIONS_ORIGINS ?? 'http://localhost:4200').split(',')
const KEY_DIR = path.resolve(process.cwd(), 'dev', 'vb-keys')
const KEY_FILE = path.join(KEY_DIR, 'ed25519.json')
const KID = 'vb-dev-1'
const KEY_FILE_MODE = 0o600
const MS_PER_SECOND = 1000
const COOKIE_PAIR_LENGTH = 2
const TOKEN_LIFETIME_SECONDS = Number(process.env.VB_DEV_TOKEN_SECONDS ?? '600')
const SESSION_COOKIE = 'vb_dev_session'
const WORKSPACE_COOKIE = 'vb_ws'
const INTERNAL_API = createVbInternalApi({
    token: process.env.VB_DEV_INTERNAL_TOKEN ?? 'vb-dev-internal-token',
    plans: { ws_acme: 'pro', ws_northwind: 'free', ws_harbor: 'starter' },
    defaultPlan: readDefaultPlan(),
})

const DEV_USERS: DevUser[] = [
    {
        id: 'usr_olive',
        email: 'olive@acme.test',
        name: 'Olive Owner',
        workspaces: [
            { id: 'ws_acme', name: 'Acme Builders', role: 'owner', agency: null },
            { id: 'ws_northwind', name: 'Northwind Remodeling', role: 'editor', agency: { id: 'ag_summit', name: 'Summit Agency' } },
            { id: 'ws_harbor', name: 'Harbor Homes', role: 'editor', agency: { id: 'ag_summit', name: 'Summit Agency' } },
        ],
    },
    {
        id: 'usr_eddie',
        email: 'eddie@acme.test',
        name: 'Eddie Editor',
        workspaces: [
            { id: 'ws_acme', name: 'Acme Builders', role: 'editor', agency: null },
        ],
    },
    {
        id: 'usr_dana',
        email: 'dana@acme.test',
        name: 'Dana Designer',
        workspaces: [
            { id: 'ws_acme', name: 'Acme Builders', role: 'designer', agency: null },
        ],
    },
]

function readDefaultPlan(): PlanId {
    const value = process.env.VB_DEV_DEFAULT_PLAN ?? 'free'
    const plan = PLAN_IDS.find((id) => id === value)
    if (plan === undefined) {
        throw new Error(`VB_DEV_DEFAULT_PLAN must be one of ${PLAN_IDS.join(', ')}`)
    }
    return plan
}

async function loadKeys(): Promise<{ privateJwk: JWK, publicJwk: JWK }> {
    if (existsSync(KEY_FILE)) {
        const stored: { privateJwk: JWK, publicJwk: JWK } = JSON.parse(readFileSync(KEY_FILE, 'utf8'))
        return stored
    }
    const { privateKey, publicKey } = await generateKeyPair('EdDSA', { extractable: true })
    const privateJwk = await exportJWK(privateKey)
    const publicJwk = await exportJWK(publicKey)
    mkdirSync(KEY_DIR, { recursive: true })
    writeFileSync(KEY_FILE, JSON.stringify({ privateJwk, publicJwk }), { mode: KEY_FILE_MODE })
    return { privateJwk, publicJwk }
}

async function main(): Promise<void> {
    const { privateJwk, publicJwk } = await loadKeys()
    const privateKey = await importJWK(privateJwk, 'EdDSA')
    const jwks = { keys: [{ ...publicJwk, kid: KID, alg: 'EdDSA', use: 'sig' }] }

    const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
        try {
            if (await INTERNAL_API.handle({ req, res })) {
                return
            }
            await handle({ req, res, privateKey, jwks })
        }
        catch (error) {
            sendJson({ req, res, status: StatusCodes.INTERNAL_SERVER_ERROR, body: { error: String(error) } })
        }
    })
    server.listen(PORT, () => {
        process.stdout.write(`vb dev issuer on http://localhost:${PORT}\n`)
    })
}

async function handle({ req, res, privateKey, jwks }: HandleParams): Promise<void> {
    const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
    if (req.method === 'OPTIONS') {
        res.writeHead(StatusCodes.NO_CONTENT, corsHeaders(req))
        res.end()
        return
    }
    if (url.pathname === '/api/automations/jwks.json') {
        sendJson({ req, res, status: StatusCodes.OK, body: jwks })
        return
    }
    if (url.pathname === '/login' && req.method === 'GET') {
        sendHtml({ res, html: loginPage(url.searchParams.get('next') ?? '/') })
        return
    }
    if (url.pathname === '/login' && req.method === 'POST') {
        const form = new URLSearchParams(await readBody(req))
        const user = DEV_USERS.find((candidate) => candidate.id === form.get('user'))
        const next = safeNext(form.get('next'))
        if (user === undefined) {
            sendHtml({ res, html: loginPage(next) })
            return
        }
        res.writeHead(StatusCodes.SEE_OTHER, {
            location: next,
            'set-cookie': [cookie({ name: SESSION_COOKIE, value: user.id }), cookie({ name: WORKSPACE_COOKIE, value: user.workspaces[0].id })],
        })
        res.end()
        return
    }
    if (url.pathname === '/logout') {
        res.writeHead(StatusCodes.SEE_OTHER, {
            location: `/login?next=${encodeURIComponent(safeNext(url.searchParams.get('next')))}`,
            'set-cookie': [cookie({ name: SESSION_COOKIE, value: '', maxAge: 0 }), cookie({ name: WORKSPACE_COOKIE, value: '', maxAge: 0 })],
        })
        res.end()
        return
    }

    const cookies = parseCookies(req.headers.cookie)
    const user = DEV_USERS.find((candidate) => candidate.id === cookies[SESSION_COOKIE])

    if (url.pathname === '/api/automations/token') {
        const fromQuery = url.searchParams.get('sub')
        if (fromQuery !== null) {
            const role = url.searchParams.get('role') === 'editor' ? 'editor' : 'owner'
            const token = await sign({
                privateKey,
                sub: fromQuery,
                wid: url.searchParams.get('wid') ?? 'ws_dev',
                wname: url.searchParams.get('wname') ?? 'Dev Workspace',
                email: url.searchParams.get('email') ?? 'owner@vb.local',
                name: url.searchParams.get('name'),
                role,
            })
            sendJson({ req, res, status: StatusCodes.OK, body: token })
            return
        }
        if (user === undefined) {
            sendJson({ req, res, status: StatusCodes.UNAUTHORIZED, body: { error: 'signed out' } })
            return
        }
        const workspace = currentWorkspace({ user, workspaceId: cookies[WORKSPACE_COOKIE] })
        if (workspace.role === 'designer') {
            sendJson({ req, res, status: StatusCodes.FORBIDDEN, body: { error: 'no automations access' } })
            return
        }
        const token = await sign({ privateKey, sub: user.id, wid: workspace.id, wname: workspace.name, email: user.email, name: user.name, role: workspace.role })
        sendJson({ req, res, status: StatusCodes.OK, body: token })
        return
    }
    if (url.pathname === '/api/automations/workspaces') {
        if (user === undefined) {
            sendJson({ req, res, status: StatusCodes.UNAUTHORIZED, body: { error: 'signed out' } })
            return
        }
        const workspace = currentWorkspace({ user, workspaceId: cookies[WORKSPACE_COOKIE] })
        sendJson({ req, res, status: StatusCodes.OK, body: { currentWorkspaceId: workspace.id, workspaces: user.workspaces } })
        return
    }
    if (url.pathname === '/api/workspaces/switch' && req.method === 'POST') {
        if (user === undefined) {
            sendJson({ req, res, status: StatusCodes.UNAUTHORIZED, body: { error: 'signed out' } })
            return
        }
        const body: unknown = JSON.parse((await readBody(req)) || '{}')
        const workspaceId = typeof body === 'object' && body !== null && 'workspaceId' in body ? String(body.workspaceId) : ''
        const target = user.workspaces.find((workspace) => workspace.id === workspaceId)
        if (target === undefined) {
            sendJson({ req, res, status: StatusCodes.FORBIDDEN, body: { error: 'no access' } })
            return
        }
        sendJson({ req, res, status: StatusCodes.OK, body: { workspaceId: target.id }, cookies: [cookie({ name: WORKSPACE_COOKIE, value: target.id })] })
        return
    }
    sendJson({ req, res, status: StatusCodes.NOT_FOUND, body: { error: 'not found' } })
}

async function sign({ privateKey, sub, wid, wname, email, name, role }: SignParams): Promise<{ token: string, expiresAt: string }> {
    const per = role === 'owner'
        ? ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
        : ['automations:read', 'automations:write', 'automations:publish']
    const now = Math.floor(Date.now() / MS_PER_SECOND)
    const expiresAt = now + TOKEN_LIFETIME_SECONDS
    const token = await new SignJWT({ wid, wname, email, name, role, per })
        .setProtectedHeader({ alg: 'EdDSA', kid: KID })
        .setSubject(sub)
        .setIssuer('vb-web')
        .setAudience('vb-automations')
        .setIssuedAt(now)
        .setExpirationTime(expiresAt)
        .sign(privateKey)
    return { token, expiresAt: new Date(expiresAt * MS_PER_SECOND).toISOString() }
}

function currentWorkspace({ user, workspaceId }: { user: DevUser, workspaceId: string | undefined }): DevWorkspace {
    return user.workspaces.find((workspace) => workspace.id === workspaceId) ?? user.workspaces[0]
}

function safeNext(next: string | null): string {
    if (next === null || next.length === 0) {
        return '/'
    }
    if (next.startsWith('/') && !next.startsWith('//')) {
        return next
    }
    return AUTOMATIONS_ORIGINS.some((origin) => next.startsWith(`${origin}/`) || next === origin) ? next : '/'
}

function corsHeaders(req: IncomingMessage): Record<string, string> {
    const origin = req.headers.origin
    if (origin === undefined || !AUTOMATIONS_ORIGINS.includes(origin)) {
        return {}
    }
    return {
        'access-control-allow-origin': origin,
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
        vary: 'Origin',
    }
}

function sendJson({ req, res, status, body, cookies = [] }: SendJsonParams): void {
    res.writeHead(status, { 'content-type': 'application/json', ...corsHeaders(req), ...(cookies.length > 0 ? { 'set-cookie': cookies } : {}) })
    res.end(JSON.stringify(body))
}

function sendHtml({ res, html }: { res: ServerResponse, html: string }): void {
    res.writeHead(StatusCodes.OK, { 'content-type': 'text/html; charset=utf-8' })
    res.end(html)
}

function loginPage(next: string): string {
    const options = DEV_USERS.map((user) => `<label style="display:block;margin:8px 0"><input type="radio" name="user" value="${user.id}"${user === DEV_USERS[0] ? ' checked' : ''}> ${user.name} (${user.email})</label>`).join('')
    return `<!DOCTYPE html><html><head><title>VirtuosoBuild dev sign-in</title></head>
<body style="font-family:system-ui;max-width:420px;margin:80px auto;color:#111315">
<h1 style="font-size:24px">Sign in to VirtuosoBuild (dev)</h1>
<p style="color:#555">This page stands in for virtuosobuild.com until that app exists.</p>
<form method="post" action="/login">${options}<input type="hidden" name="next" value="${escapeHtml(next)}">
<button style="margin-top:16px;padding:10px 16px;background:#111315;color:#fff;border:0;border-radius:8px">Sign in</button></form>
</body></html>`
}

function escapeHtml(value: string): string {
    return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function cookie({ name, value, maxAge }: { name: string, value: string, maxAge?: number }): string {
    return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax${maxAge === undefined ? '' : `; Max-Age=${maxAge}`}`
}

function parseCookies(header: string | undefined): Record<string, string> {
    return Object.fromEntries((header ?? '').split(';').map((part) => part.trim().split('=')).filter((pair) => pair.length === COOKIE_PAIR_LENGTH).map(([key, value]) => [key, decodeURIComponent(value)]))
}

async function readBody(req: IncomingMessage): Promise<string> {
    const chunks: Buffer[] = []
    for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
    }
    return Buffer.concat(chunks).toString('utf8')
}

main().catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`)
    process.exit(1)
})

type DevWorkspace = {
    id: string
    name: string
    role: 'owner' | 'editor' | 'designer'
    agency: { id: string, name: string } | null
}

type DevUser = {
    id: string
    email: string
    name: string
    workspaces: DevWorkspace[]
}

type HandleParams = {
    req: IncomingMessage
    res: ServerResponse
    privateKey: CryptoKey | Uint8Array
    jwks: { keys: JWK[] }
}

type SignParams = {
    privateKey: CryptoKey | Uint8Array
    sub: string
    wid: string
    wname: string
    email: string
    name: string | null
    role: 'owner' | 'editor'
}

type SendJsonParams = {
    req: IncomingMessage
    res: ServerResponse
    status: number
    body: unknown
    cookies?: string[]
}
