import { createServer, IncomingMessage, ServerResponse } from 'http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import path from 'path'
import { exportJWK, generateKeyPair, importJWK, JWK, SignJWT } from 'jose'

const PORT = Number(process.env.VB_DEV_ISSUER_PORT ?? '4300')
const KEY_DIR = path.resolve(process.cwd(), 'dev', 'vb-keys')
const KEY_FILE = path.join(KEY_DIR, 'ed25519.json')
const KID = 'vb-dev-1'
const TOKEN_LIFETIME_SECONDS = 600

async function loadKeys(): Promise<{ privateJwk: JWK, publicJwk: JWK }> {
    if (existsSync(KEY_FILE)) {
        const stored: { privateJwk: JWK, publicJwk: JWK } = JSON.parse(readFileSync(KEY_FILE, 'utf8'))
        return stored
    }
    const { privateKey, publicKey } = await generateKeyPair('EdDSA', { extractable: true })
    const privateJwk = await exportJWK(privateKey)
    const publicJwk = await exportJWK(publicKey)
    mkdirSync(KEY_DIR, { recursive: true })
    writeFileSync(KEY_FILE, JSON.stringify({ privateJwk, publicJwk }), { mode: 0o600 })
    return { privateJwk, publicJwk }
}

async function main(): Promise<void> {
    const { privateJwk, publicJwk } = await loadKeys()
    const privateKey = await importJWK(privateJwk, 'EdDSA')
    const jwks = { keys: [{ ...publicJwk, kid: KID, alg: 'EdDSA', use: 'sig' }] }

    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
        handle({ req, res, privateKey, jwks }).catch((error: unknown) => {
            res.writeHead(500, { 'content-type': 'application/json' })
            res.end(JSON.stringify({ error: String(error) }))
        })
    })
    server.listen(PORT, '127.0.0.1', () => {
        process.stdout.write(`vb dev issuer on http://127.0.0.1:${PORT}\n`)
    })
}

async function handle({ req, res, privateKey, jwks }: HandleParams): Promise<void> {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)
    if (url.pathname === '/api/automations/jwks.json') {
        sendJson({ res, status: 200, body: jwks })
        return
    }
    if (url.pathname === '/api/automations/token') {
        const q = url.searchParams
        const role = q.get('role') === 'editor' ? 'editor' : 'owner'
        const per = role === 'owner'
            ? ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
            : ['automations:read', 'automations:write', 'automations:publish']
        const now = Math.floor(Date.now() / 1000)
        const expiresAt = now + TOKEN_LIFETIME_SECONDS
        const token = await new SignJWT({
            wid: q.get('wid') ?? 'ws_dev',
            wname: q.get('wname') ?? 'Dev Workspace',
            email: q.get('email') ?? 'owner@vb.local',
            name: q.get('name'),
            role,
            per,
        })
            .setProtectedHeader({ alg: 'EdDSA', kid: KID })
            .setSubject(q.get('sub') ?? 'usr_dev')
            .setIssuer('vb-web')
            .setAudience('vb-automations')
            .setIssuedAt(now)
            .setExpirationTime(expiresAt)
            .sign(privateKey)
        sendJson({ res, status: 200, body: { token, expiresAt: new Date(expiresAt * 1000).toISOString() } })
        return
    }
    sendJson({ res, status: 404, body: { error: 'not found' } })
}

function sendJson({ res, status, body }: { res: ServerResponse, status: number, body: unknown }): void {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
}

main().catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`)
    process.exit(1)
})

type HandleParams = {
    req: IncomingMessage
    res: ServerResponse
    privateKey: CryptoKey | Uint8Array
    jwks: { keys: JWK[] }
}
