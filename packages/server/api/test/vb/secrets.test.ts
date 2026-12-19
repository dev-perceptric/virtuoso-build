import { createServer, Server } from 'http'
import { AddressInfo } from 'net'
import { apId } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import jwt from 'jsonwebtoken'
import { databaseConnection } from '../../src/app/database/database-connection'
import { encryptUtils } from '../../src/app/helper/encryption'
import { setupTestEnvironment } from '../helpers/test-setup'

const CANARY = 'vb-canary-secret-7f3a91c2'
const OWNER_PERMISSIONS = ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
const SETUP_TIMEOUT_MS = 120_000
const TEST_JWT_SECRET = 'secret'

let app: FastifyInstance
let jwksServer: Server
let token: string
let projectId: string
let platformId: string
let connectionId: string
let externalId: string
let output: string[] = []

beforeAll(async () => {
    const { privateKey, publicKey } = await generateKeyPair('EdDSA', { extractable: true })
    const jwk = await exportJWK(publicKey)
    jwksServer = createServer((_req, res) => {
        res.writeHead(StatusCodes.OK, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ keys: [{ ...jwk, kid: 'test', alg: 'EdDSA' }] }))
    })
    await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve))
    process.env.AP_VB_JWKS_URL = `http://127.0.0.1:${addressOf(jwksServer).port}/jwks.json`
    app = await setupTestEnvironment({ fresh: true })
    const signUp = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email: 'admin@vb.test', password: 'Password1234!', firstName: 'Ada', lastName: 'Admin', trackEvents: false, newsLetter: false },
    })
    expect(signUp.statusCode).toBe(StatusCodes.OK)
    token = await new SignJWT({ wid: 'ws_s', wname: 'Secrets workspace', email: 's@vb.test', name: null, role: 'owner', per: OWNER_PERMISSIONS })
        .setProtectedHeader({ alg: 'EdDSA', kid: 'test' })
        .setSubject('usr_s')
        .setIssuer('vb-web')
        .setAudience('vb-automations')
        .setIssuedAt()
        .setExpirationTime('10m')
        .sign(privateKey)
    const projects = await call({ method: 'GET', url: '/api/v1/projects' })
    const project = JSON.parse(projects.body).data[0]
    projectId = project.id
    platformId = project.platformId
    connectionId = apId()
    externalId = 'canary-connection'
    await databaseConnection().getRepository('app_connection').save({
        id: connectionId,
        displayName: 'Canary connection',
        externalId,
        type: 'SECRET_TEXT',
        status: 'ACTIVE',
        platformId: project.platformId,
        pieceName: '@activepieces/piece-webhook',
        pieceVersion: '0.3.1',
        projectIds: [projectId],
        scope: 'PROJECT',
        value: await encryptUtils.encryptObject({ type: 'SECRET_TEXT', secret_text: CANARY }),
    })
}, SETUP_TIMEOUT_MS)

afterAll(async () => {
    await new Promise<void>((resolve) => jwksServer.close(() => resolve()))
})

beforeEach(() => {
    output = []
    vi.spyOn(process.stdout, 'write').mockImplementation(record)
    vi.spyOn(process.stderr, 'write').mockImplementation(record)
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('VirtuosoBuild secrets audit', () => {
    it('stores the connection secret encrypted', async () => {
        const rows: unknown = await databaseConnection().query('SELECT value::text AS value FROM app_connection WHERE id = $1', [connectionId])
        expect(JSON.stringify(rows)).not.toContain(CANARY)
    })

    it('never returns the secret in user API answers or logs', async () => {
        const urls = [
            `/api/v1/app-connections?projectId=${projectId}&limit=100`,
            `/api/v1/app-connections/${connectionId}`,
            `/api/v1/app-connections/owners?projectId=${projectId}`,
            `/api/v1/projects/${projectId}`,
            '/api/v1/vb/session',
            '/api/v1/flags',
        ]
        const answers = await Promise.all(urls.map((url) => call({ method: 'GET', url })))
        expect(answers.map((answer) => answer.statusCode)).toEqual(urls.map(() => StatusCodes.OK))
        expect(answers.some((answer) => answer.body.includes(connectionId))).toBe(true)
        expect(answers.filter((answer) => answer.body.includes(CANARY)).length).toBe(0)
        expect(output.join('')).not.toContain(CANARY)
    })

    it('keeps the engine-only connection route closed to user tokens', async () => {
        const res = await call({ method: 'GET', url: `/api/v1/worker/app-connections/${externalId}?projectId=${projectId}` })
        expect(res.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(res.body).not.toContain(CANARY)
        expect(output.join('')).not.toContain(CANARY)
    })

    it('gives the secret only to the engine of the same project', async () => {
        const engineToken = jwt.sign({ type: PrincipalType.ENGINE, id: apId(), projectId, platform: { id: platformId } }, TEST_JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h', keyid: '1', issuer: 'activepieces' })
        const res = await app.inject({ method: 'GET', url: `/api/v1/worker/app-connections/${externalId}?projectId=${projectId}`, headers: { authorization: `Bearer ${engineToken}` } })
        expect(res.statusCode).toBe(StatusCodes.OK)
        expect(res.body).toContain(CANARY)
        expect(output.join('')).not.toContain(CANARY)
    })
})

function record(chunk: string | Uint8Array): boolean {
    output.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'))
    return true
}

async function call({ method, url }: { method: 'GET', url: string }): Promise<{ statusCode: number, body: string }> {
    const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` } })
    return { statusCode: res.statusCode, body: res.body }
}

function addressOf(server: Server): AddressInfo {
    const address = server.address()
    if (address === null || typeof address === 'string') {
        throw new Error('server has no port')
    }
    return address
}
