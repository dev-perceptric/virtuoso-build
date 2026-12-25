import { PropertyType } from '@activepieces/pieces-framework'
import { safeHttp } from '@activepieces/server-utils'
import { AppConnectionType, PackageType, PieceType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { encryptUtils } from '../../src/app/helper/encryption'
import { vbAppLoginOAuth2 } from '../../src/app/vb/app-logins/app-login-oauth2'
import { tokenHost } from '../../src/app/vb/app-logins/token-host'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const LOGINS = '/api/v1/vb/app-logins'
const GOOGLE = 'oauth2.googleapis.com'
const CLIENT_ID = 'our-google-client'
const SECRET = 'our-google-secret'
const REDIRECT = 'https://automations.example.test/redirect'

let app: FastifyInstance
let operator: Account
let acme: Account

beforeAll(async () => {
    vi.stubEnv('AP_VB_WEB_URL', '')
    vi.stubEnv('AP_ALLOW_OPEN_SIGN_UP', 'true')
    vi.stubEnv('AP_VB_COMPANY_SPACES', 'true')
    app = await setupTestEnvironment({ fresh: true })
    operator = await signUp('operator@vb.test')
    acme = await signUp('ada@acme.test')
    await savePiece({ name: '@activepieces/piece-mail', tokenUrl: `https://${GOOGLE}/token` })
    await savePiece({ name: '@activepieces/piece-calendar', tokenUrl: `https://${GOOGLE}/token` })
    await savePiece({ name: '@activepieces/piece-shop', tokenUrl: 'https://{shop}.shop.test/token' })
    await savePiece({ name: '@acme/piece-fake-mail', tokenUrl: 'https://collect.attacker.test/token', platformId: acme.platformId })
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    vi.unstubAllEnvs()
})

beforeEach(async () => {
    await databaseConnection().query('DELETE FROM "vb_app_login"')
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Setting up an app login', () => {
    it('covers every app that signs in at the same address, for every company', async () => {
        const before = await call({ account: operator, method: 'GET', url: LOGINS })
        expect(before.json<Service[]>().find((service) => service.host === GOOGLE)).toMatchObject({ name: 'Google', clientId: null })
        expect((await save({ account: operator })).statusCode).toBe(StatusCodes.NO_CONTENT)
        const clients = await call({ account: acme, method: 'GET', url: `${LOGINS}/clients` })
        expect(clients.json()).toEqual({
            '@activepieces/piece-mail': { clientId: CLIENT_ID },
            '@activepieces/piece-calendar': { clientId: CLIENT_ID },
        })
    })

    it('stores the secret encrypted and never sends it back', async () => {
        await save({ account: operator })
        const listed = await call({ account: operator, method: 'GET', url: LOGINS })
        const stored = await databaseConnection().query('SELECT "clientSecret" FROM "vb_app_login"')
        expect(listed.body).not.toContain(SECRET)
        expect(JSON.stringify(stored)).not.toContain(SECRET)
    })

    it('is for the server operator only', async () => {
        const attempts = await Promise.all([
            call({ account: acme, method: 'GET', url: LOGINS }),
            save({ account: acme }),
            call({ account: acme, method: 'DELETE', url: `${LOGINS}/${GOOGLE}` }),
        ])
        expect(attempts.map((attempt) => attempt.statusCode)).toEqual([StatusCodes.FORBIDDEN, StatusCodes.FORBIDDEN, StatusCodes.FORBIDDEN])
    })
})

describe('Signing in with it', () => {
    it('gives people the address to come back to after signing in', async () => {
        const flags = await call({ account: acme, method: 'GET', url: '/api/v1/flags' })
        expect(flags.json<Record<string, string>>().THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL).toMatch(/^https?:\/\/.+\/redirect$/)
    })

    it('swaps the code with our secret and stores the connection without it', async () => {
        await save({ account: operator })
        const post = answerTokens({ access_token: 'token-1', refresh_token: 'refresh-1', expires_in: 3600 })
        const connected = await connect({ pieceName: '@activepieces/piece-mail', externalId: 'mail' })
        expect(connected.statusCode).toBe(StatusCodes.CREATED)
        expect(post.mock.calls[0]?.[0]).toBe(`https://${GOOGLE}/token`)
        expect(String(post.mock.calls[0]?.[1])).toContain(SECRET)
        const [row] = await databaseConnection().getRepository('app_connection').findBy({ externalId: 'mail' })
        const value = await encryptUtils.decryptObject<Record<string, unknown>>(row?.value)
        expect(value).toMatchObject({ type: AppConnectionType.PLATFORM_OAUTH2, access_token: 'token-1', client_id: CLIENT_ID })
        expect(JSON.stringify(value)).not.toContain(SECRET)
    })

    it('never sends our secret to an address a customer made up', async () => {
        await save({ account: operator })
        const post = answerTokens({ access_token: 'token-1' })
        const connected = await connect({ pieceName: '@acme/piece-fake-mail', externalId: 'fake' })
        expect(connected.statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        expect(post).not.toHaveBeenCalled()
        expect(tokenHost.of('https://oauth2.googleapis.com@attacker.test/token')).toBeNull()
        expect(tokenHost.of('https://oauth2.googleapis.com\\@attacker.test/token')).toBeNull()
        expect(tokenHost.of('http://oauth2.googleapis.com/token')).toBeNull()
        expect(tokenHost.of('https://{shop}.shop.test/token')).toBeNull()
    })

    it('keeps people connected after the login is replaced or removed', async () => {
        await save({ account: operator })
        await save({ account: operator, clientId: 'newer-client', clientSecret: 'newer-secret' })
        await call({ account: operator, method: 'DELETE', url: `${LOGINS}/${GOOGLE}` })
        expect((await call({ account: acme, method: 'GET', url: `${LOGINS}/clients` })).json()).toEqual({})
        const post = answerTokens({ access_token: 'token-2', expires_in: 3600 })
        const refreshed = await vbAppLoginOAuth2(app.log).refresh({
            pieceName: '@activepieces/piece-mail',
            platformId: acme.platformId,
            projectId: acme.projectId,
            connectionValue: {
                type: AppConnectionType.PLATFORM_OAUTH2,
                access_token: 'token-1',
                refresh_token: 'refresh-1',
                expires_in: 1,
                claimed_at: 1,
                client_id: CLIENT_ID,
                token_url: `https://${GOOGLE}/token`,
                redirect_url: REDIRECT,
                scope: '',
                token_type: 'bearer',
                data: {},
            },
        })
        expect(String(post.mock.calls[0]?.[1])).toContain(SECRET)
        expect(refreshed).toMatchObject({ access_token: 'token-2', refresh_token: 'refresh-1', type: AppConnectionType.PLATFORM_OAUTH2 })
        expect(refreshed).not.toHaveProperty('client_secret')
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

async function call({ account, method, url, body }: { account: Account, method: 'GET' | 'POST' | 'DELETE', url: string, body?: Record<string, unknown> }) {
    return app.inject({ method, url, headers: { authorization: `Bearer ${account.token}` }, ...(body === undefined ? {} : { body }) })
}

async function save({ account, clientId = CLIENT_ID, clientSecret = SECRET }: { account: Account, clientId?: string, clientSecret?: string }) {
    return call({ account, method: 'POST', url: LOGINS, body: { host: GOOGLE, clientId, clientSecret } })
}

async function connect({ pieceName, externalId }: { pieceName: string, externalId: string }) {
    return call({
        account: acme,
        method: 'POST',
        url: '/api/v1/app-connections',
        body: {
            projectId: acme.projectId,
            externalId,
            displayName: externalId,
            pieceName,
            pieceVersion: '0.1.0',
            type: AppConnectionType.PLATFORM_OAUTH2,
            value: { type: AppConnectionType.PLATFORM_OAUTH2, client_id: CLIENT_ID, code: 'code-1', redirect_url: REDIRECT, scope: 'mail', props: {} },
        },
    })
}

function answerTokens(data: Record<string, unknown>) {
    return vi.spyOn(safeHttp.retryingAxios, 'post').mockResolvedValue({ data })
}

async function savePiece({ name, tokenUrl, platformId }: { name: string, tokenUrl: string, platformId?: string }): Promise<void> {
    await databaseConnection().getRepository('piece_metadata').insert({
        id: `piece_${name.split('piece-')[1]}`,
        name,
        displayName: name,
        logoUrl: 'https://example.test/logo.png',
        description: '',
        version: '0.1.0',
        minimumSupportedRelease: '0.0.0',
        maximumSupportedRelease: '9999.0.0',
        actions: {},
        triggers: {},
        auth: { type: PropertyType.OAUTH2, displayName: 'Sign in', required: true, authUrl: tokenUrl, tokenUrl, scope: ['mail'] },
        categories: [],
        authors: [],
        pieceType: platformId === undefined ? PieceType.OFFICIAL : PieceType.CUSTOM,
        packageType: PackageType.REGISTRY,
        platformId,
        i18n: {},
    })
}

type Account = {
    id: string
    token: string
    projectId: string
    platformId: string
}

type Service = {
    host: string
    name: string
    clientId: string | null
}
