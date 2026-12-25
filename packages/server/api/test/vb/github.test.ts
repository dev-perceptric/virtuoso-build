import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { serviceHttp } from '../../src/app/vb/library/connections/service-calls'
import { githubText } from '../../src/app/vb/library/github/github-text'
import { vbLibraryIndexer } from '../../src/app/vb/library/library-indexer'
import { vbLibraryQueue } from '../../src/app/vb/library/library-queue'
import { LIBRARY_LIMITS } from '../../src/app/vb/library/library-settings'
import { FakeGithub, fakeGithub } from '../helpers/fake-github'
import { Account, LIBRARY, LibraryCalls, libraryCalls, Source, WAIT } from '../helpers/library-calls'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const EVENTS = `${LIBRARY}/github/events`
const { githubPauseMs, pagesPerGithub } = LIBRARY_LIMITS

let app: FastifyInstance
let github: FakeGithub
let on: LibraryCalls
let operator: Account
let acme: Account
let oak: Account
let docs: string
let secret: string

beforeAll(async () => {
    Object.entries({
        AP_VB_WEB_URL: '',
        AP_ALLOW_OPEN_SIGN_UP: 'true',
        AP_VB_COMPANY_SPACES: 'true',
        AP_VB_LIBRARY: 'true',
        AP_VB_GITHUB: 'true',
    }).forEach(([name, value]) => vi.stubEnv(name, value))
    app = await setupTestEnvironment({ fresh: true })
    on = libraryCalls({ app, kind: 'github' })
    operator = await on.signUp('operator@vb.test')
    acme = await on.signUp('ada@acme.test')
    oak = await on.signUp('maya@oak.test')
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    vi.unstubAllEnvs()
})

beforeEach(async () => {
    vi.stubEnv('AP_VB_GITHUB', 'true')
    Object.assign(LIBRARY_LIMITS, { githubPauseMs: 0, pagesPerGithub })
    await databaseConnection().query('DELETE FROM "vb_library_login"')
    await databaseConnection().query('DELETE FROM "vb_source"')
    await databaseConnection().query('DELETE FROM "vb_github_app"')
    github = fakeGithub()
    vi.spyOn(serviceHttp, 'send').mockImplementation((request) => github.answer(request))
    docs = github.addRepository({
        name: 'docs',
        files: {
            'README.md': '# Welcome\nStart here.',
            'docs/returns.md': '---\ntitle: Returns\n---\n## Damaged goods\nCustomers get a **full refund** within 30 days.',
            'src/index.ts': 'export const password = 1',
            'node_modules/x/README.md': 'Not ours',
            'LICENSE.txt': 'Not useful',
        },
    })
    secret = github.addRepository({ name: 'salaries', isPrivate: true, files: { 'README.md': '# Salaries\nAda earns ninety thousand.' } })
    github.addIssue({ repositoryId: docs, title: 'Printer jams', body: 'The printer in Oslo jams.', said: ['Turn the green knob.'] })
    github.addIssue({ repositoryId: docs, title: 'New couriers', body: 'We now use Swift Couriers.', isPull: true })
    github.addIssue({ repositoryId: docs, title: 'Bump left-pad', isPull: true, by: 'dependabot[bot]' })
    const setUp = await on.call({ account: operator, method: 'POST', url: `${LIBRARY}/github/app`, body: { code: 'good' } })
    expect(setUp.statusCode, setUp.body).toBe(StatusCodes.OK)
})

afterEach(() => {
    vi.restoreAllMocks()
    Object.assign(LIBRARY_LIMITS, { githubPauseMs, pagesPerGithub })
})

describe('Connecting GitHub', () => {
    it('reads documents, issues and pull requests, but no code and no robot work', async () => {
        const source = await add()
        expect(source).toMatchObject({ kind: 'github', status: 'ready', error: null, refresh: 'daily', pages: 4 })
        expect(await on.titlesOf(source.id)).toEqual(['#1 Printer jams', '#2 New couriers', 'Returns', 'Welcome'])
        const [best] = await on.find({ account: acme, query: 'refund for damaged goods' })
        expect(best).toMatchObject({ title: 'Returns', kind: 'github', url: 'https://github.com/acme/docs/blob/main/docs/returns.md' })
        expect(best.text).toContain('full refund within 30 days')
        expect((await on.find({ account: acme, query: 'green knob' }))[0]).toMatchObject({ title: '#1 Printer jams', url: 'https://github.com/acme/docs/issues/1' })
        expect(await on.find({ account: acme, query: 'password' })).toEqual([])
    })

    it('offers only repositories that the person can open and the app is on', async () => {
        github.repository(secret).isInstalled = false
        const loginId = await on.connect({ account: acme, code: github.grant({ repositoryIds: [docs, secret] }) })
        expect((await on.choices({ account: acme, loginId })).json()).toMatchObject({ accountName: 'ada', chosen: [], isCutOff: false, places: [{ id: docs, title: 'acme/docs', isPrivate: false }] })
        const other = await on.connect({ account: acme, code: github.grant({ repositoryIds: [docs] }) })
        expect((await on.addWith({ account: acme, loginId: other, placeIds: [secret] })).json()).toMatchObject({ params: { message: 'nothing_chosen' } })
    })

    it('keeps teams apart', async () => {
        const team = await on.secondTeam(acme)
        await add()
        await add({ account: team, placeIds: [secret] })
        expect(await on.find({ account: acme, query: 'Ada earns' })).toEqual([])
        expect((await on.find({ account: team, query: 'Ada earns' })).map((match) => match.title)).toEqual(['Salaries'])
        expect(await on.find({ account: oak, query: 'Ada earns refund' })).toEqual([])
    })

    it('lets nobody else use a sign-in or see a connection', async () => {
        const loginId = await on.connect({ account: acme, code: github.grant({ repositoryIds: [docs] }) })
        const team = await on.secondTeam(acme)
        for (const account of [oak, team]) {
            expect((await on.choices({ account, loginId })).json()).toMatchObject({ params: { message: 'github_not_connected' } })
            expect((await on.addWith({ account, loginId, placeIds: [docs] })).json()).toMatchObject({ params: { message: 'github_not_connected' } })
        }
        const source = await add()
        expect((await on.call({ account: oak, method: 'GET', url: `${LIBRARY}/sources/${source.id}/connection` })).statusCode).toBeGreaterThanOrEqual(400)
        expect((await on.call({ account: acme, method: 'GET', url: `${LIBRARY}/sources/${source.id}/connection` })).json()).toMatchObject({ kind: 'github', accountName: 'ada', connectedBy: 'Test Person', places: [{ id: docs }] })
    })

    it('keeps no personal key, and hides the keys of our app', async () => {
        const source = await add()
        const [login] = await databaseConnection().query('SELECT * FROM "vb_library_login" WHERE "sourceId" = $1', [source.id])
        expect(login.tokens).toBeNull()
        const stored = JSON.stringify(await databaseConnection().query('SELECT * FROM "vb_github_app"'))
        expect(stored).not.toContain('our-github-secret')
        expect(stored).not.toContain('PRIVATE KEY')
        const wrong = await on.call({ account: acme, method: 'POST', url: `${LIBRARY}/connections`, body: { projectId: acme.projectId, kind: 'github', code: 'made-up' } })
        expect(wrong.json()).toMatchObject({ params: { message: 'github_not_connected' } })
    })

    it('is off without the switch or without our app', async () => {
        const status = async (): Promise<unknown> => (await on.call({ account: acme, method: 'GET', url: `${LIBRARY}/status` })).json<{ github: unknown }>().github
        expect(await status()).toEqual({ clientId: 'our-github', installAddress: 'https://github.com/apps/oak-knowledge/installations/new', isLive: false })
        const source = await add()
        await on.call({ account: operator, method: 'DELETE', url: `${LIBRARY}/github/app` })
        expect(await status()).toBeNull()
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 4 })
        vi.stubEnv('AP_VB_GITHUB', 'false')
        github.calls.length = 0
        expect((await on.call({ account: acme, method: 'POST', url: `${LIBRARY}/connections`, body: { projectId: acme.projectId, kind: 'github', code: 'x' } })).statusCode).toBeGreaterThanOrEqual(400)
        await vbLibraryIndexer(app.log).sync({ sourceId: source.id })
        await vbLibraryIndexer(app.log).applyChange({ sourceId: source.id, change: { type: 'files', placeId: docs } })
        expect(github.calls).toEqual([])
    })
})

describe('Setting up our GitHub App', () => {
    it('is only for the person who runs the server', async () => {
        const requests = [
            { method: 'GET' as const, url: `${LIBRARY}/github/app` },
            { method: 'POST' as const, url: `${LIBRARY}/github/app/form`, body: {} },
            { method: 'POST' as const, url: `${LIBRARY}/github/app`, body: { code: 'good' } },
            { method: 'DELETE' as const, url: `${LIBRARY}/github/app` },
        ]
        for (const request of requests) {
            expect((await on.call({ account: acme, ...request })).statusCode).toBeGreaterThanOrEqual(400)
        }
        expect((await on.call({ account: operator, ...requests[0] })).json()).toMatchObject({ app: { name: 'Oak Knowledge', address: 'https://github.com/apps/oak-knowledge', lastEventAt: null } })
    })

    it('asks GitHub for reading only', async () => {
        const form = (await on.call({ account: operator, method: 'POST', url: `${LIBRARY}/github/app/form`, body: { organization: 'acme' } })).json<{ address: string, manifest: string }>()
        expect(form.address).toBe('https://github.com/organizations/acme/settings/apps/new')
        const manifest = JSON.parse(form.manifest)
        expect(new Set(Object.values(manifest.default_permissions))).toEqual(new Set(['read']))
        expect(manifest.hook_attributes.url).toContain('/v1/vb/library/github/events')
        expect(manifest.redirect_url).toContain('/redirect')
        expect((await on.call({ account: operator, method: 'POST', url: `${LIBRARY}/github/app`, body: { code: 'bad' } })).json()).toMatchObject({ params: { message: 'github_app_not_created' } })
    })
})

describe('The daily check', () => {
    it('reads only what changed', async () => {
        const source = await add()
        github.repository(docs).files.set('docs/returns.md', '# Returns\nCustomers get a full refund within 60 days.')
        github.editIssue({ repositoryId: docs, number: 1, body: 'The printer in Bergen jams.' })
        github.calls.length = 0
        await on.check({ account: acme, sourceId: source.id })
        expect(github.calls.filter((path) => path.includes('/blobs/'))).toHaveLength(1)
        expect(github.calls.filter((path) => path.endsWith('/comments'))).toHaveLength(1)
        expect((await on.find({ account: acme, query: 'full refund' }))[0].text).toContain('60 days')
        expect((await on.find({ account: acme, query: 'printer' })).map((match) => match.text).join()).toContain('Bergen')
    })

    it('drops deleted files and issues', async () => {
        const source = await add()
        github.repository(docs).files.delete('docs/returns.md')
        github.repository(docs).issues.delete(1)
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 2 })
        expect(await on.find({ account: acme, query: 'refund printer knob' })).toEqual([])
    })

    it('drops a repository that we may no longer read, and says so', async () => {
        const source = await add({ placeIds: [docs, secret] })
        expect(source.pages).toBe(5)
        github.repository(secret).isInstalled = false
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', error: 'github_some_lost', pages: 4 })
        github.suspend(1)
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', error: 'github_no_access', pages: 0 })
    })

    it('keeps the copy when GitHub has trouble', async () => {
        const source = await add()
        for (const status of [400, 403]) {
            github.breakWith(status)
            expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', pages: 4 })
            github.breakWith(null)
        }
        github.plan({ status: 403, body: { message: 'API rate limit exceeded' }, headers: { 'retry-after': '0.01' } }, { status: 502, body: '', headers: { 'retry-after': '0.01' } })
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', error: null, pages: 4 })
    })

    it('says so when there is more than fits, and follows a renamed repository', async () => {
        Object.assign(LIBRARY_LIMITS, { pagesPerGithub: 3 })
        const source = await add()
        expect(source).toMatchObject({ status: 'ready', error: 'github_too_big', pages: 3 })
        Object.assign(LIBRARY_LIMITS, { pagesPerGithub })
        github.repository(docs).name = 'handbook'
        await on.check({ account: acme, sourceId: source.id })
        expect((await on.find({ account: acme, query: 'full refund' }))[0].url).toContain('/acme/handbook/blob/main/docs/returns.md')
    })

    it('reads long lists of issues to the end', async () => {
        for (let index = 0; index < 130; index++) {
            github.addIssue({ repositoryId: docs, title: `Chair ${index}` })
        }
        expect((await add()).pages).toBe(134)
    })
})

describe('Changes that GitHub tells us about', () => {
    it('shows new text shortly after a push or an answer', async () => {
        const source = await add()
        github.repository(docs).files.set('docs/returns.md', '# Returns\nCustomers get a full refund within 90 days.')
        github.repository(docs).files.set('docs/hours.md', '# Opening hours\nClosed on Monday.')
        github.repository(docs).files.delete('README.md')
        expect((await send({ name: 'push', body: { ref: 'refs/heads/main' } })).statusCode).toBe(StatusCodes.OK)
        await vi.waitFor(async () => expect(await on.titlesOf(source.id)).toEqual(['#1 Printer jams', '#2 New couriers', 'Opening hours', 'Returns']), WAIT)
        expect((await on.find({ account: acme, query: 'full refund' }))[0].text).toContain('90 days')
        github.editIssue({ repositoryId: docs, number: 1, body: 'Solved with a new cable.' })
        await send({ name: 'issue_comment', body: { action: 'created', issue: { number: 1 } } })
        await vi.waitFor(async () => expect((await on.find({ account: acme, query: 'printer cable' })).map((match) => match.text).join()).toContain('new cable'), WAIT)
        github.repository(docs).issues.delete(1)
        await send({ name: 'issues', body: { action: 'deleted', issue: { number: 1 } } })
        await vi.waitFor(async () => expect(await on.titlesOf(source.id)).not.toContain('#1 Printer jams'), WAIT)
    })

    it('removes the copy right away when the app is taken off a repository', async () => {
        const source = await add({ placeIds: [docs, secret] })
        github.repository(secret).isInstalled = false
        await send({ name: 'installation_repositories', body: { action: 'removed' } })
        await vi.waitFor(async () => expect(await on.titlesOf(source.id)).not.toContain('Salaries'), WAIT)
        await vi.waitFor(async () => expect(await on.settled({ account: acme, sourceId: source.id })).toMatchObject({ error: 'github_some_lost' }), WAIT)
    })

    it('ignores other branches and repositories nobody picked', async () => {
        await add()
        const apply = vi.spyOn(vbLibraryQueue(app.log), 'addChange')
        github.calls.length = 0
        await send({ name: 'push', body: { ref: 'refs/heads/try-out' } })
        await send({ name: 'pull_request', body: { action: 'synchronize', pull_request: { number: 2 } } })
        await send({ name: 'push', repositoryId: secret, body: { ref: 'refs/heads/main' } })
        await send({ name: 'ping', body: {} })
        await new Promise((resolve) => setTimeout(resolve, 500))
        expect(apply).not.toHaveBeenCalled()
        expect(github.calls).toEqual([])
    })

    it('refuses events that GitHub did not sign', async () => {
        await add()
        github.calls.length = 0
        const body = github.event({ repositoryId: docs, ref: 'refs/heads/main' })
        for (const signature of ['', 'sha256=00', github.sign({ body, key: 'guess' }), github.sign({ body: `${body} ` })]) {
            expect((await post({ name: 'push', body, signature })).statusCode).toBe(StatusCodes.UNAUTHORIZED)
        }
        expect(github.calls).toEqual([])
        expect((await on.call({ account: operator, method: 'GET', url: `${LIBRARY}/github/app` })).json()).toMatchObject({ app: { lastEventAt: null } })
        await send({ name: 'ping', body: {} })
        expect((await on.call({ account: operator, method: 'GET', url: `${LIBRARY}/github/app` })).json()).toMatchObject({ app: { lastEventAt: expect.any(String) } })
    })
})

describe('Changing and disconnecting GitHub', () => {
    it('drops unpicked repositories at once', async () => {
        const source = await add({ placeIds: [docs, secret] })
        const loginId = await on.connect({ account: acme, code: github.grant({ repositoryIds: [docs, secret] }) })
        expect((await on.choices({ account: acme, loginId, sourceId: source.id })).json<{ chosen: string[] }>().chosen.sort()).toEqual([docs, secret].sort())
        github.breakWith(null)
        const changed = await on.change({ account: acme, sourceId: source.id, code: github.grant({ repositoryIds: [docs, secret] }), placeIds: [secret] })
        expect(changed.pages).toBe(1)
        expect(await on.settled({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 1 })
        expect(await on.titlesOf(source.id)).toEqual(['Salaries'])
        expect(await on.countOf('"vb_library_login" WHERE "sourceId" IS NOT NULL')).toBe(1)
    })

    it('removes the whole copy and the connection', async () => {
        const source = await add()
        expect((await on.call({ account: acme, method: 'DELETE', url: `${LIBRARY}/sources/${source.id}` })).statusCode).toBe(StatusCodes.NO_CONTENT)
        for (const table of ['vb_source', 'vb_document', 'vb_piece', 'vb_library_login']) {
            expect(await on.countOf(`"${table}"`), table).toBe(0)
        }
    })

    it('forgets a sign-in that was never finished', async () => {
        await on.connect({ account: acme, code: github.grant({ repositoryIds: [docs] }) })
        await vbLibraryQueue(app.log).sweep()
        expect(await on.countOf('"vb_library_login"')).toBe(1)
        await databaseConnection().query('UPDATE "vb_library_login" SET "created" = now() - interval \'2 hours\'')
        await vbLibraryQueue(app.log).sweep()
        expect(await on.countOf('"vb_library_login"')).toBe(0)
    })
})

describe('Reading GitHub text', () => {
    it('keeps what a person reads', () => {
        const repository = { id: 1, full_name: 'acme/docs', html_url: 'https://github.com/acme/docs', private: false, default_branch: 'main' }
        const { title, text } = githubText.document({
            repository,
            path: 'guide.md',
            raw: '# Guide\r\n<!-- hidden -->\n[![build](https://x.test/b.svg)](https://x.test)\n<p align="center">Hello</p>\n\n`a <b> c`\n```\n<!-- stays -->\n```',
        })
        expect(title).toBe('Guide')
        expect(text).toContain('acme/docs: guide.md')
        expect(text).toContain('Hello')
        expect(text).toContain('`a <b> c`')
        expect(text).toContain('<!-- stays -->')
        expect(text).not.toContain('hidden')
        expect(text).not.toContain('b.svg')
    })
})

async function add({ account = acme, placeIds = [docs] }: { account?: Account, placeIds?: string[] } = {}): Promise<Source> {
    return on.add({ account, code: github.grant({ repositoryIds: placeIds }), placeIds })
}

async function send({ name, body, repositoryId = docs }: { name: string, body: Record<string, unknown>, repositoryId?: string }) {
    const text = github.event({ repositoryId, ...body })
    return post({ name, body: text, signature: github.sign({ body: text }) })
}

async function post({ name, body, signature }: { name: string, body: string, signature: string }) {
    return app.inject({ method: 'POST', url: EVENTS, headers: { 'content-type': 'application/json', 'x-github-event': name, 'x-github-delivery': crypto.randomUUID(), 'x-hub-signature-256': signature }, payload: body })
}
