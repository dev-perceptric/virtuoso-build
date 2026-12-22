import { apId } from '@activepieces/core-utils'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { setupTestEnvironment } from '../helpers/test-setup'

const PASSWORD = 'Password1234!'
const SETUP_TIMEOUT_MS = 120_000
const OPERATOR_ROUTES = [
    '/api/v1/health/system',
    '/api/v1/health/diagnostics',
    '/api/v1/worker-machines',
    '/api/v1/worker-machines/queue-metrics',
    '/api/v1/worker-machines/queue-metrics/prometheus',
    '/api/v1/worker-machines/sandbox-metrics/prometheus',
]

let app: FastifyInstance
let operator: Account
let ada: Account
let grace: Account

beforeAll(async () => {
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    process.env.AP_VB_COMPANY_SPACES = 'true'
    app = await setupTestEnvironment({ fresh: true })
    operator = await signUp('operator@vb.test', 'Olive')
    ada = await signUp('ada@acme.test', 'Ada')
    grace = await signUp('grace@globex.test', 'Grace')
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    delete process.env.AP_ALLOW_OPEN_SIGN_UP
    delete process.env.AP_VB_COMPANY_SPACES
})

describe('company spaces', () => {
    it('gives every sign-up its own company, project and admin role', () => {
        expect(new Set([operator.platformId, ada.platformId, grace.platformId]).size).toBe(3)
        expect(new Set([operator.projectId, ada.projectId, grace.projectId]).size).toBe(3)
        expect(ada.platformRole).toBe('ADMIN')
        expect(grace.platformRole).toBe('ADMIN')
    })

    it('lists coworkers only', async () => {
        const res = await get({ account: ada, url: '/api/v1/users' })
        expect(res.statusCode).toBe(StatusCodes.OK)
        const emails = res.json<{ data: { email: string }[] }>().data.map((user) => user.email)
        expect(emails).toEqual(['ada@acme.test'])
    })

    it('signs people back in to their own company', async () => {
        const res = await app.inject({ method: 'POST', url: '/api/v1/authentication/sign-in', body: { email: 'grace@globex.test', password: PASSWORD } })
        expect(res.statusCode).toBe(StatusCodes.OK)
        expect(res.json<Account>().platformId).toBe(grace.platformId)
        expect(res.json<Account>().projectId).toBe(grace.projectId)
    })

    it('keeps one company admin out of another company', async () => {
        const project = await get({ account: ada, url: `/api/v1/projects/${grace.projectId}` })
        expect(project.statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        const platform = await get({ account: ada, url: `/api/v1/platforms/${grace.platformId}` })
        expect(platform.statusCode).toBe(StatusCodes.FORBIDDEN)
        const role = await post({ account: ada, url: `/api/v1/users/${grace.id}`, body: { platformRole: 'MEMBER' } })
        expect(role.statusCode).toBe(StatusCodes.NOT_FOUND)
        const person = await get({ account: ada, url: `/api/v1/users/${grace.id}` })
        expect(person.statusCode).toBe(StatusCodes.NOT_FOUND)
        const projects = await get({ account: ada, url: '/api/v1/projects' })
        expect(projects.body).not.toContain(grace.projectId)
    })

    it('lets each company set up its own AI key', async () => {
        const created = await post({
            account: ada,
            url: '/api/v1/ai-providers',
            body: { provider: 'custom', displayName: 'Acme AI', auth: { apiKey: 'acme-key' }, config: { apiKeyHeader: 'Authorization', baseUrl: 'https://ai.acme.test/v1', models: [{ modelId: 'acme-1', modelName: 'Acme 1', modelType: 'text' }] } },
        })
        expect(created.statusCode).toBe(StatusCodes.OK)
        const own = await get({ account: ada, url: '/api/v1/ai-providers/configs' })
        expect(own.body).toContain('Acme AI')
        const other = await get({ account: grace, url: '/api/v1/ai-providers/configs' })
        expect(other.statusCode).toBe(StatusCodes.OK)
        expect(other.body).not.toContain('Acme AI')
    })

    it.each(OPERATOR_ROUTES)('shows %s to the server operator only', async (url) => {
        const denied = await get({ account: ada, url })
        expect(denied.statusCode).toBe(StatusCodes.FORBIDDEN)
        const allowed = await get({ account: operator, url })
        expect(allowed.statusCode).not.toBe(StatusCodes.FORBIDDEN)
    })

    it('blocks custom app uploads from customers', async () => {
        const res = await post({ account: ada, url: '/api/v1/pieces', body: { packageType: 'REGISTRY', scope: 'PLATFORM', pieceName: '@acme/piece-x', pieceVersion: '0.0.1' } })
        expect(res.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('never sends a sign-up to a mailing list', async () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch')
        const previous = process.env.AP_ENVIRONMENT
        process.env.AP_ENVIRONMENT = 'prod'
        await signUp(`list-${apId().toLowerCase()}@vb.test`, 'Lin')
        process.env.AP_ENVIRONMENT = previous
        const urls = fetchSpy.mock.calls.map(([input]) => String(input))
        fetchSpy.mockRestore()
        expect(urls.filter((url) => url.includes('addContact'))).toEqual([])
    })
})

async function signUp(email: string, firstName: string): Promise<Account> {
    const res = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: PASSWORD, firstName, lastName: 'Test', trackEvents: false, newsLetter: false },
    })
    expect(res.statusCode).toBe(StatusCodes.OK)
    return res.json<Account>()
}

async function get({ account, url }: { account: Account, url: string }) {
    return app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${account.token}` } })
}

async function post({ account, url, body }: { account: Account, url: string, body: Record<string, unknown> }) {
    return app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${account.token}` }, body })
}

type Account = {
    id: string
    token: string
    platformId: string
    projectId: string
    platformRole: string
}
