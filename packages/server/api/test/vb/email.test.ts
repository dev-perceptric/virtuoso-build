import { apId, ErrorCode } from '@activepieces/core-utils'
import { ApFlagId, InvitationType, OtpType, PlatformRole } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { smtpEmailSender } from '../../src/app/vb/ce/email'
import { FakeSmtpServer, ReceivedEmail, startFakeSmtpServer } from '../helpers/fake-smtp-server'
import { setupTestEnvironment, teardownTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const EMAILS_PER_HOUR = 5
const OLD_PASSWORD = 'old-password-1'
const NEW_PASSWORD = 'new-password-2'
const SENDER = 'hello@virtuosobuild.test'

let app: FastifyInstance
let smtp: FakeSmtpServer
let adminToken: string

beforeAll(async () => {
    smtp = await startFakeSmtpServer()
    useSmtp()
    vi.stubEnv('AP_ALLOW_OPEN_SIGN_UP', 'true')
    app = await setupTestEnvironment({ fresh: true })
    const adminEmail = await signUp()
    adminToken = (await signIn({ email: adminEmail, password: OLD_PASSWORD })).json().token
}, SETUP_TIMEOUT_MS)

afterAll(async () => {
    vi.unstubAllEnvs()
    await teardownTestEnvironment()
    await new Promise((resolve) => smtp.server.close(resolve))
})

beforeEach(() => {
    useSmtp()
    smtp.messages.length = 0
    smtp.state.rejectsMail = false
})

describe('whether email is on', () => {
    it('tells the web app email is on when every setting is there', async () => {
        const flags = await app.inject({ method: 'GET', url: '/api/v1/flags' })
        expect(flags.json()[ApFlagId.SMTP_CONFIGURED]).toBe(true)
    })

    it.each(['AP_SMTP_HOST', 'AP_SMTP_PORT', 'AP_SMTP_USERNAME', 'AP_SMTP_PASSWORD', 'AP_SMTP_SENDER_EMAIL'])('is off when %s is empty', (name) => {
        vi.stubEnv(name, '')
        expect(smtpEmailSender(app.log).isSmtpConfigured()).toBe(false)
    })
})

describe('resetting a forgotten password', () => {
    it('emails a link that sets a new password once', async () => {
        const email = await signUp()
        await requestReset(email)
        const message = await nextEmail(email)
        expect(message.raw).toContain(SENDER)
        expect(message.raw).toContain('Subject: Reset your password')
        const link = resetLink(message)

        expect((await signIn({ email, password: OLD_PASSWORD })).statusCode).toBe(StatusCodes.OK)
        expect((await reset(link)).statusCode).toBe(StatusCodes.NO_CONTENT)
        expect((await signIn({ email, password: OLD_PASSWORD })).statusCode).toBe(StatusCodes.UNAUTHORIZED)
        expect((await signIn({ email, password: NEW_PASSWORD })).statusCode).toBe(StatusCodes.OK)
        expect((await reset(link)).statusCode).toBe(StatusCodes.GONE)
    })

    it('signs out sessions that were open before the reset', async () => {
        const email = await signUp()
        const { token } = (await signIn({ email, password: OLD_PASSWORD })).json()
        expect((await listProjects(token)).statusCode).toBe(StatusCodes.OK)
        await requestReset(email)
        await reset(resetLink(await nextEmail(email)))
        expect((await listProjects(token)).json().code).toBe(ErrorCode.SESSION_EXPIRED)
    })

    it('refuses a wrong code and keeps the old password', async () => {
        const email = await signUp()
        await requestReset(email)
        const { identityId } = resetLink(await nextEmail(email))

        expect((await reset({ identityId, otp: 'wrong' })).statusCode).toBe(StatusCodes.GONE)
        expect((await signIn({ email, password: OLD_PASSWORD })).statusCode).toBe(StatusCodes.OK)
    })

    it('answers the same for an address nobody uses, and sends nothing', async () => {
        const email = `${apId().toLowerCase()}@example.com`
        expect((await requestReset(email)).statusCode).toBe(StatusCodes.NO_CONTENT)
        await new Promise((resolve) => setTimeout(resolve, 300))
        expect(emailsTo(email)).toHaveLength(0)
    })

    it('answers the same when the mail server refuses the email', async () => {
        const email = await signUp()
        smtp.state.rejectsMail = true
        expect((await requestReset(email)).statusCode).toBe(StatusCodes.NO_CONTENT)
    })

    it('stops after five emails an hour to one address', async () => {
        const email = await signUp()
        for (let request = 0; request < EMAILS_PER_HOUR + 2; request++) {
            await requestReset(email)
        }
        await vi.waitFor(() => expect(emailsTo(email)).toHaveLength(EMAILS_PER_HOUR))
        await new Promise((resolve) => setTimeout(resolve, 300))
        expect(emailsTo(email)).toHaveLength(EMAILS_PER_HOUR)
    })

    it('does not send a verification email to an address that is already verified', async () => {
        const email = await signUp()
        await app.inject({ method: 'POST', url: '/api/v1/otp', body: { email, type: OtpType.EMAIL_VERIFICATION } })
        await new Promise((resolve) => setTimeout(resolve, 300))
        expect(emailsTo(email)).toHaveLength(0)
    })
})

describe('inviting someone', () => {
    it('emails the invite link and leaves it out of the reply', async () => {
        const email = `${apId().toLowerCase()}@example.com`
        const response = await invite(email)
        expect(response.statusCode).toBe(StatusCodes.CREATED)
        expect(response.json().link).toBeUndefined()

        const message = await nextEmail(email)
        expect(decodeEntities(message.raw)).toContain('/invitation?token=')
        expect(message.raw).not.toMatch(/activepieces/i)
    })

    it('gives the admin the link to share when the email cannot be sent', async () => {
        smtp.state.rejectsMail = true
        const response = await invite(`${apId().toLowerCase()}@example.com`)
        expect(response.statusCode).toBe(StatusCodes.CREATED)
        expect(response.json().link).toContain('/invitation?token=')
    })

    it('gives the admin the link when email is off', async () => {
        vi.stubEnv('AP_SMTP_HOST', '')
        const email = `${apId().toLowerCase()}@example.com`
        const response = await invite(email)
        expect(response.json().link).toContain('/invitation?token=')
        expect(emailsTo(email)).toHaveLength(0)
    })
})

function useSmtp(): void {
    vi.stubEnv('AP_SMTP_HOST', '127.0.0.1')
    vi.stubEnv('AP_SMTP_PORT', String(smtp.port))
    vi.stubEnv('AP_SMTP_USERNAME', 'user')
    vi.stubEnv('AP_SMTP_PASSWORD', 'pass')
    vi.stubEnv('AP_SMTP_SENDER_EMAIL', SENDER)
    vi.stubEnv('AP_SMTP_TLS_REJECT_UNAUTHORIZED', 'false')
}

async function signUp(): Promise<string> {
    const email = `${apId().toLowerCase()}@example.com`
    const response = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: OLD_PASSWORD, firstName: 'Ada', lastName: 'Lovelace', trackEvents: false, newsLetter: false },
    })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return email
}

function signIn(body: { email: string, password: string }) {
    return app.inject({ method: 'POST', url: '/api/v1/authentication/sign-in', body })
}

function requestReset(email: string) {
    return app.inject({ method: 'POST', url: '/api/v1/otp', body: { email, type: OtpType.PASSWORD_RESET } })
}

function reset({ identityId, otp }: ResetLink) {
    return app.inject({ method: 'POST', url: '/api/v1/authn/local/reset-password', body: { identityId, otp, newPassword: NEW_PASSWORD } })
}

function invite(email: string) {
    return app.inject({
        method: 'POST',
        url: '/api/v1/user-invitations',
        headers: { authorization: `Bearer ${adminToken}` },
        body: { email, type: InvitationType.PLATFORM, platformRole: PlatformRole.MEMBER },
    })
}

function listProjects(token: string) {
    return app.inject({ method: 'GET', url: '/api/v1/projects', headers: { authorization: `Bearer ${token}` } })
}

function emailsTo(address: string): ReceivedEmail[] {
    return smtp.messages.filter(({ to }) => to.toLowerCase() === address)
}

async function nextEmail(to: string): Promise<ReceivedEmail> {
    return vi.waitFor(() => {
        const [message] = emailsTo(to)
        if (message === undefined) {
            throw new Error(`No email for ${to} yet`)
        }
        return message
    }, { timeout: 5000 })
}

function resetLink(message: ReceivedEmail): ResetLink {
    const href = /href="([^"]*reset-password[^"]*)"/.exec(message.raw)?.[1] ?? ''
    const url = new URL(decodeEntities(href))
    return { identityId: url.searchParams.get('identityId') ?? '', otp: url.searchParams.get('otpcode') ?? '' }
}

function decodeEntities(html: string): string {
    return html.replace(/&#x([0-9A-F]+);/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16))).replaceAll('&amp;', '&')
}

type ResetLink = {
    identityId: string
    otp: string
}
