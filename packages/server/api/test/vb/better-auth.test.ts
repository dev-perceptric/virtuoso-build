import { createHmac } from 'node:crypto'
import { isNil } from '@activepieces/core-utils'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { VbSignUpSourceEntity } from '../../src/app/vb/sign-up-source/sign-up-source.entity'
import { setupTestEnvironment } from '../helpers/test-setup'

const { sendOtp } = vi.hoisted(() => ({ sendOtp: vi.fn() }))
vi.mock('../../src/app/vb/ce/email', () => ({
    emailService: () => ({ sendInvitation: vi.fn(), sendOtp, sendPlatformDeleted: vi.fn(), sendProjectMemberAdded: vi.fn() }),
    smtpEmailSender: () => ({ isSmtpConfigured: () => true }),
}))

const PASSWORD = 'Password1234!'
const NEW_PASSWORD = 'Different5678!'
const SETUP_TIMEOUT_MS = 120_000
const AUTH = '/api/v1/vb/auth'

let app: FastifyInstance
let origin: string
let ada: Account

beforeAll(async () => {
    process.env.AP_VB_COMPANY_SPACES = 'true'
    process.env.AP_VB_BETTER_AUTH = 'true'
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    process.env.AP_GOOGLE_CLIENT_ID = 'google-client'
    process.env.AP_GOOGLE_CLIENT_SECRET = 'google-secret'
    origin = new URL(process.env.AP_FRONTEND_URL ?? '').origin
    app = await setupTestEnvironment({ fresh: true })
    await signUp('operator@vb.test')
    ada = await signUp('ada@acme.test')
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    ['AP_VB_COMPANY_SPACES', 'AP_VB_BETTER_AUTH', 'AP_ALLOW_OPEN_SIGN_UP', 'AP_GOOGLE_CLIENT_ID', 'AP_GOOGLE_CLIENT_SECRET'].forEach((name) => delete process.env[name])
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('sign-in with Better Auth', () => {
    it('signs an existing person in with the password they already have', async () => {
        const browser = newBrowser()
        const res = await browser.post('/sign-in/email', { email: 'Ada@acme.test', password: PASSWORD })
        expect(res.statusCode).toBe(StatusCodes.OK)
        expect(res.body).not.toContain('$2b$')
        const account = await browser.post('/token')
        expect(account.statusCode).toBe(StatusCodes.OK)
        expect(account.json()).toMatchObject({ id: ada.id, platformId: ada.platformId, projectId: ada.projectId })
        const projects = await app.inject({ method: 'GET', url: '/api/v1/projects', headers: { authorization: `Bearer ${account.json<Account>().token}` } })
        expect(projects.statusCode).toBe(StatusCodes.OK)
    })

    it('refuses a wrong password, an unknown email and a missing session', async () => {
        const wrong = await newBrowser().post('/sign-in/email', { email: 'ada@acme.test', password: 'Wrong1234!' })
        const unknown = await newBrowser().post('/sign-in/email', { email: 'nobody@acme.test', password: PASSWORD })
        expect([wrong.statusCode, unknown.statusCode]).toEqual([StatusCodes.UNAUTHORIZED, StatusCodes.UNAUTHORIZED])
        expect(wrong.body).toBe(unknown.body)
        expect((await newBrowser().post('/token')).statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('only opens the routes it needs and refuses other websites', async () => {
        for (const path of ['/sign-up/email', '/update-user', '/delete-user', '/change-email', '/two-factor/view-backup-codes']) {
            expect((await newBrowser().post(path, {})).statusCode).toBe(StatusCodes.NOT_FOUND)
        }
        const browser = newBrowser()
        await browser.post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })
        const foreign = await browser.post('/sign-out', {}, { origin: 'https://evil.test' })
        expect(foreign.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('signs out', async () => {
        const browser = newBrowser()
        await browser.post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })
        expect((await browser.post('/sign-out')).statusCode).toBe(StatusCodes.OK)
        expect((await browser.post('/token')).statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('refuses a reset link after the 10 minutes the email promises', async () => {
        await signUp('late@globex.test')
        sendOtp.mockClear()
        await newBrowser().post('/request-password-reset', { email: 'late@globex.test' })
        await vi.waitFor(() => expect(sendOtp).toHaveBeenCalledTimes(1))
        const { otp } = sendOtp.mock.calls[0][0]
        sendOtp.mockClear()
        const now = Date.now()
        const [link] = await databaseConnection().query('SELECT "expiresAt" FROM "vb_auth_verification" WHERE "identifier" = $1', [`reset-password:${otp}`])
        const secondsLeft = (new Date(link.expiresAt).getTime() - now) / 1000
        expect(secondsLeft).toBeGreaterThan(9 * 60)
        expect(secondsLeft).toBeLessThanOrEqual(10 * 60)
        await databaseConnection().query('UPDATE "vb_auth_verification" SET "expiresAt" = $2 WHERE "identifier" = $1', [`reset-password:${otp}`, new Date(now - 1000)])
        expect((await newBrowser().post('/reset-password', { token: otp, newPassword: NEW_PASSWORD })).statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('resets a password by email and ends every open session', async () => {
        const grace = await signUp('grace@globex.test')
        const browser = newBrowser()
        await browser.post('/sign-in/email', { email: 'grace@globex.test', password: PASSWORD })
        expect((await browser.post('/request-password-reset', { email: 'grace@globex.test' })).statusCode).toBe(StatusCodes.OK)
        await vi.waitFor(() => expect(sendOtp).toHaveBeenCalledTimes(1))
        const { otp, type, userIdentity } = sendOtp.mock.calls[0][0]
        expect({ type, email: userIdentity.email }).toEqual({ type: 'PASSWORD_RESET', email: 'grace@globex.test' })

        const reset = await newBrowser().post('/reset-password', { token: otp, newPassword: NEW_PASSWORD })
        expect(reset.statusCode).toBe(StatusCodes.OK)
        expect((await newBrowser().post('/reset-password', { token: otp, newPassword: PASSWORD })).statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect((await browser.post('/token')).statusCode).toBe(StatusCodes.FORBIDDEN)
        const stale = await app.inject({ method: 'GET', url: '/api/v1/projects', headers: { authorization: `Bearer ${grace.token}` } })
        expect(stale.statusCode).toBeGreaterThanOrEqual(StatusCodes.UNAUTHORIZED)

        expect((await newBrowser().post('/sign-in/email', { email: 'grace@globex.test', password: PASSWORD })).statusCode).toBe(StatusCodes.UNAUTHORIZED)
        expect((await newBrowser().post('/sign-in/email', { email: 'grace@globex.test', password: NEW_PASSWORD })).statusCode).toBe(StatusCodes.OK)
        expect((await oldSignIn({ email: 'grace@globex.test', password: NEW_PASSWORD })).statusCode).toBe(StatusCodes.OK)
    })

    it('ends the Better Auth session when the app signs the person out everywhere', async () => {
        const browser = newBrowser()
        await browser.post('/sign-in/email', { email: 'operator@vb.test', password: PASSWORD })
        await databaseConnection().query('UPDATE "user_identity" SET "tokenVersion" = \'changed\' WHERE "email" = $1', ['operator@vb.test'])
        expect((await browser.post('/token')).statusCode).toBe(StatusCodes.FORBIDDEN)
    })
})

describe('two-step login', () => {
    let secret: string
    let backupCodes: string[]

    it('turns on only after a correct code', async () => {
        const browser = newBrowser()
        await browser.post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })
        expect((await browser.post('/two-factor/enable', { password: 'Wrong1234!' })).statusCode).toBe(StatusCodes.BAD_REQUEST)
        const enabled = await browser.post('/two-factor/enable', { password: PASSWORD })
        expect(enabled.statusCode).toBe(StatusCodes.OK)
        const { totpURI, backupCodes: codes } = enabled.json<{ totpURI: string, backupCodes: string[] }>()
        expect(await accountOf(ada.token)).toEqual({ hasPassword: true, twoStepLogin: false, googleAvailable: true, googleConnected: false })
        secret = new URL(totpURI).searchParams.get('secret') ?? ''
        backupCodes = codes
        expect(new URL(totpURI).searchParams.get('issuer')).toBe('VirtuosoBuild')
        expect((await newBrowser().post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })).json()).not.toHaveProperty('twoFactorRedirect')
        expect((await browser.post('/two-factor/verify-totp', { code: totp(secret) })).statusCode).toBe(StatusCodes.OK)
        expect(await accountOf(ada.token)).toMatchObject({ twoStepLogin: true })
    })

    it('asks for the code before it gives access', async () => {
        const browser = newBrowser()
        const first = await browser.post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })
        expect(first.json()).toMatchObject({ twoFactorRedirect: true })
        expect((await browser.post('/token')).statusCode).toBe(StatusCodes.FORBIDDEN)
        expect((await browser.post('/two-factor/verify-totp', { code: '000000' })).statusCode).toBe(StatusCodes.UNAUTHORIZED)
        expect((await browser.post('/two-factor/verify-totp', { code: totp(secret) })).statusCode).toBe(StatusCodes.OK)
        expect((await browser.post('/token')).json()).toMatchObject({ id: ada.id })
    })

    it('accepts each backup code once', async () => {
        const [code] = backupCodes
        const statuses = [StatusCodes.OK, StatusCodes.UNAUTHORIZED]
        for (const status of statuses) {
            const browser = newBrowser()
            await browser.post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })
            expect((await browser.post('/two-factor/verify-backup-code', { code })).statusCode).toBe(status)
        }
    })

    it('does not let the old sign-in skip the second step', async () => {
        const res = await oldSignIn({ email: 'Ada@acme.test', password: PASSWORD })
        expect(res.statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        expect(res.body).not.toContain('token"')
        expect((await oldSignIn({ email: 'operator@vb.test', password: PASSWORD })).statusCode).toBe(StatusCodes.OK)
    })

    it('turns off with the password', async () => {
        const browser = newBrowser()
        await browser.post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })
        await browser.post('/two-factor/verify-totp', { code: totp(secret) })
        expect((await browser.post('/two-factor/disable', { password: 'Wrong1234!' })).statusCode).toBe(StatusCodes.BAD_REQUEST)
        expect((await browser.post('/two-factor/disable', { password: PASSWORD })).statusCode).toBe(StatusCodes.OK)
        expect((await newBrowser().post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })).json()).not.toHaveProperty('twoFactorRedirect')
    })
})

describe('Google sign-in', () => {
    it('is offered when Google is set up', async () => {
        const flags = await app.inject({ method: 'GET', url: '/api/v1/flags' })
        expect(flags.json()).toMatchObject({ VB_BETTER_AUTH: true, THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP: { google: true } })
    })

    it('is hidden when the Google settings are empty', async () => {
        process.env.AP_GOOGLE_CLIENT_ID = ''
        const flags = await app.inject({ method: 'GET', url: '/api/v1/flags' })
        process.env.AP_GOOGLE_CLIENT_ID = 'google-client'
        expect(flags.json()).toMatchObject({ THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP: { google: false } })
    })

    it('gives a new person their own company', async () => {
        const browser = newBrowser()
        const landed = await googleSignIn({ browser, profile: { sub: 'g-1', email: 'lin@initech.test', email_verified: true, name: 'Lin Chen' } })
        expect(landed).toBe('/sign-in?google=done')
        const account = await browser.post('/token')
        expect(account.json()).toMatchObject({ email: 'lin@initech.test', firstName: 'Lin', lastName: 'Chen', platformRole: 'ADMIN' })
        expect(account.json<Account>().platformId).not.toBe(ada.platformId)
        expect(await accountOf(account.json<Account>().token)).toMatchObject({ hasPassword: false, googleConnected: true })
        const tokens: unknown[] = await databaseConnection().query('SELECT 1 FROM "vb_auth_account" WHERE "accessToken" IS NOT NULL OR "idToken" IS NOT NULL')
        expect(tokens).toHaveLength(0)
        const again = newBrowser()
        await googleSignIn({ browser: again, profile: { sub: 'g-1', email: 'lin@initech.test', email_verified: true, name: 'Lin Chen' } })
        expect((await again.post('/token')).json<Account>().id).toBe(account.json<Account>().id)
    })

    it('remembers which page a new Google person came from', async () => {
        const browser = newBrowser()
        await googleSignIn({ browser, profile: { sub: 'g-page', email: 'page@acme.test', email_verified: true, name: 'Page Person', given_name: 'Page', family_name: 'Person' } })
        const attribution = { utm_source: 'automation-page', utm_content: 'hubspot-page' }
        const account = await browser.post('/token', { attribution })
        expect(account.statusCode).toBe(StatusCodes.OK)
        const userId = account.json<Account>().id
        await vi.waitFor(async () => {
            const rows = await databaseConnection().getRepository(VbSignUpSourceEntity).findBy({ userId })
            expect(rows).toMatchObject([{ source: 'automation-page', page: 'hubspot-page' }])
        })
    })

    it('does not take over an account that has a password until its owner links Google', async () => {
        const stranger = newBrowser()
        const profile = { sub: 'g-2', email: 'operator@vb.test', email_verified: true, name: 'Op Erator' }
        expect(await googleSignIn({ browser: stranger, profile })).toContain('error=account_not_linked')
        expect((await stranger.post('/token')).statusCode).toBe(StatusCodes.FORBIDDEN)

        const owner = newBrowser()
        await owner.post('/sign-in/email', { email: 'operator@vb.test', password: PASSWORD })
        await googleSignIn({ browser: owner, profile, startPath: '/link-social' })
        const later = newBrowser()
        expect(await googleSignIn({ browser: later, profile })).toBe('/sign-in?google=done')
        expect((await later.post('/token')).json()).toMatchObject({ email: 'operator@vb.test' })
    })

    it('refuses unverified emails, and strangers when sign-up is closed', async () => {
        const unverified = await googleSignIn({ browser: newBrowser(), profile: { sub: 'g-3', email: 'x@y.test', email_verified: false, name: 'X' } })
        expect(unverified).toContain('error=')
        process.env.AP_ALLOW_OPEN_SIGN_UP = 'false'
        const closed = await googleSignIn({ browser: newBrowser(), profile: { sub: 'g-4', email: 'z@y.test', email_verified: true, name: 'Z' } })
        process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
        expect(closed).toContain('error=')
        const rows: unknown[] = await databaseConnection().query('SELECT 1 FROM "user_identity" WHERE "email" IN (\'x@y.test\', \'z@y.test\')')
        expect(rows).toHaveLength(0)
    })
})

describe('when the setting is off', () => {
    it('closes the new routes and keeps the old sign-in working', async () => {
        process.env.AP_VB_BETTER_AUTH = 'false'
        const off = await newBrowser().post('/sign-in/email', { email: 'ada@acme.test', password: PASSWORD })
        const old = await oldSignIn({ email: 'ada@acme.test', password: PASSWORD })
        process.env.AP_VB_BETTER_AUTH = 'true'
        expect(off.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect(old.statusCode).toBe(StatusCodes.OK)
    })
})

async function googleSignIn({ browser, profile, startPath = '/sign-in/social' }: { browser: Browser, profile: Record<string, unknown>, startPath?: string }): Promise<string> {
    const started = await browser.post(startPath, { provider: 'google', callbackURL: '/sign-in?google=done', errorCallbackURL: '/sign-in' })
    expect(started.statusCode).toBe(StatusCodes.OK)
    const target = new URL(started.json<{ url: string }>().url)
    expect(target.searchParams.get('redirect_uri')).toBe(`${origin}${AUTH}/callback/google`)
    const idToken = ['{"alg":"none"}', JSON.stringify(profile), 'x'].map((part) => Buffer.from(part).toString('base64url')).join('.')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ access_token: 'a', id_token: idToken, token_type: 'Bearer', expires_in: 3600 }), { headers: { 'content-type': 'application/json' } })))
    const res = await browser.get(`/callback/google?code=c&state=${encodeURIComponent(target.searchParams.get('state') ?? '')}`)
    vi.unstubAllGlobals()
    expect(res.statusCode).toBe(StatusCodes.MOVED_TEMPORARILY)
    return String(res.headers.location).replace(origin, '')
}

function newBrowser() {
    const cookies = new Map<string, string>()
    const send = async ({ method, path, body, headers }: { method: 'GET' | 'POST', path: string, body?: Record<string, unknown>, headers?: Record<string, string> }) => {
        const res = await app.inject({
            method,
            url: `${AUTH}${path}`,
            headers: { origin, cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '), ...headers },
            ...(isNil(body) ? {} : { body }),
        })
        res.cookies.forEach((cookie) => {
            if (cookie.maxAge === 0) {
                cookies.delete(cookie.name)
            }
            else {
                cookies.set(cookie.name, encodeURIComponent(cookie.value))
            }
        })
        return res
    }
    return {
        get: (path: string) => send({ method: 'GET', path }),
        post: (path: string, body: Record<string, unknown> = {}, headers: Record<string, string> = {}) => send({ method: 'POST', path, body, headers }),
    }
}

function totp(secret: string): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
    const bits = [...secret.replace(/=+$/, '')].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('')
    const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)))
    const counter = Buffer.alloc(8)
    counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
    const digest = createHmac('sha1', key).update(counter).digest()
    const offset = digest[digest.length - 1] & 0xf
    return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

async function accountOf(token: string): Promise<unknown> {
    return (await app.inject({ method: 'GET', url: `${AUTH}/account`, headers: { authorization: `Bearer ${token}` } })).json()
}

async function oldSignIn({ email, password }: { email: string, password: string }) {
    return app.inject({ method: 'POST', url: '/api/v1/authentication/sign-in', body: { email, password } })
}

async function signUp(email: string): Promise<Account> {
    const res = await app.inject({ method: 'POST', url: '/api/v1/authentication/sign-up', body: { email, password: PASSWORD, firstName: 'Test', lastName: 'Person', trackEvents: false, newsLetter: false } })
    expect(res.statusCode).toBe(StatusCodes.OK)
    return res.json<Account>()
}

type Browser = ReturnType<typeof newBrowser>

type Account = {
    id: string
    token: string
    platformId: string
    projectId: string
}
