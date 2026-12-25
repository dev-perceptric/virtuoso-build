import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { encryptUtils } from '../../src/app/helper/encryption'
import { confluenceText } from '../../src/app/vb/library/confluence/confluence-text'
import { serviceHttp } from '../../src/app/vb/library/connections/service-calls'
import { vbLibraryIndexer } from '../../src/app/vb/library/library-indexer'
import { LIBRARY_LIMITS } from '../../src/app/vb/library/library-settings'
import { FakeConfluence, fakeConfluence } from '../helpers/fake-confluence'
import { Account, LIBRARY, LibraryCalls, libraryCalls, Source } from '../helpers/library-calls'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const { confluencePauseMs, pagesPerConfluence } = LIBRARY_LIMITS

let app: FastifyInstance
let confluence: FakeConfluence
let on: LibraryCalls
let operator: Account
let acme: Account
let oak: Account
let ids: { shop: string, people: string, returns: string, couriers: string, board: string, minutes: string, folder: string }

beforeAll(async () => {
    Object.entries({
        AP_VB_WEB_URL: '',
        AP_ALLOW_OPEN_SIGN_UP: 'true',
        AP_VB_COMPANY_SPACES: 'true',
        AP_VB_LIBRARY: 'true',
        AP_VB_CONFLUENCE: 'true',
    }).forEach(([name, value]) => vi.stubEnv(name, value))
    app = await setupTestEnvironment({ fresh: true })
    on = libraryCalls({ app, kind: 'confluence' })
    operator = await on.signUp('operator@vb.test')
    acme = await on.signUp('ada@acme.test')
    oak = await on.signUp('maya@oak.test')
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    vi.unstubAllEnvs()
})

beforeEach(async () => {
    vi.stubEnv('AP_VB_CONFLUENCE', 'true')
    Object.assign(LIBRARY_LIMITS, { confluencePauseMs: 0, pagesPerConfluence })
    await databaseConnection().query('DELETE FROM "vb_library_login"')
    await databaseConnection().query('DELETE FROM "vb_source"')
    await databaseConnection().query('DELETE FROM "vb_app_login"')
    const appSecret = JSON.stringify(await encryptUtils.encryptString('our-atlassian-secret'))
    await databaseConnection().query('INSERT INTO "vb_app_login" ("id", "tokenHost", "clientId", "clientSecret", "active") VALUES (\'atlassian-app\', \'auth.atlassian.com\', \'our-atlassian\', $1, true)', [appSecret])
    confluence = fakeConfluence()
    vi.spyOn(serviceHttp, 'send').mockImplementation((request) => confluence.answer(request))
    const shop = confluence.addSpace({ name: 'Shop' })
    const people = confluence.addSpace({ name: 'People' })
    confluence.addSpace({ name: 'Ada', type: 'personal' })
    const returns = confluence.add({ spaceId: shop, title: 'Returns', text: '<h2>Damaged goods</h2><p>Customers get a <strong>full refund</strong> within 30 days.</p>' })
    const folder = confluence.add({ spaceId: shop, title: 'Partners', type: 'folder' })
    const couriers = confluence.add({ spaceId: shop, title: 'Couriers', text: '<p>Swift Couriers pick up on Tuesday.</p>', parentId: folder })
    const board = confluence.add({ spaceId: shop, title: 'Board', text: '<p>We plan to sell the Oslo shop.</p>', restriction: 'VIEW_RESTRICTED' })
    const minutes = confluence.add({ spaceId: shop, title: 'Minutes', text: '<p>The board agreed on a merger.</p>', parentId: board })
    confluence.add({ spaceId: people, title: 'Salaries', text: '<p>Ada earns ninety thousand.</p>' })
    ids = { shop, people, returns, couriers, board, minutes, folder }
})

afterEach(() => {
    vi.restoreAllMocks()
    Object.assign(LIBRARY_LIMITS, { confluencePauseMs, pagesPerConfluence })
})

describe('Connecting Confluence', () => {
    it('reads the chosen spaces and finds the right page', async () => {
        const source = await add()
        expect(source).toMatchObject({ kind: 'confluence', status: 'ready', error: null, refresh: 'daily', pages: 2 })
        const [best] = await on.find({ account: acme, query: 'refund for damaged goods' })
        expect(best).toMatchObject({ title: 'Returns', kind: 'confluence', heading: 'Returns > Damaged goods', url: `https://acme.atlassian.net/wiki/spaces/K${ids.shop}/pages/${ids.returns}` })
        expect(best.text).toContain('Customers get a full refund within 30 days.')
        expect(await on.find({ account: acme, query: 'Ada earns' })).toEqual([])
    })

    it('leaves out pages that only some people may open, with everything below them', async () => {
        const source = await add()
        expect(await on.titlesOf(source.id)).toEqual(['Couriers', 'Returns'])
        expect(await on.find({ account: acme, query: 'merger Oslo board' })).toEqual([])
        confluence.edit({ id: ids.folder, restriction: 'VIEW_RESTRICTED' })
        confluence.edit({ id: ids.returns, restriction: 'EDIT_RESTRICTED' })
        await on.check({ account: acme, sourceId: source.id })
        expect(await on.titlesOf(source.id)).toEqual(['Returns'])
    })

    it('leaves out what it cannot be sure about', async () => {
        confluence.edit({ id: ids.couriers, parentType: 'whiteboard' })
        confluence.edit({ id: ids.returns, parentId: ids.returns, parentType: 'page' })
        confluence.add({ spaceId: ids.shop, title: 'Hours', text: '<p>Closed on Monday.</p>' })
        const source = await add()
        expect(await on.titlesOf(source.id)).toEqual(['Hours'])
        confluence.refuseRestrictions()
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', error: 'confluence_refused', pages: 1 })
    })

    it('offers spaces, but no personal ones', async () => {
        const loginId = await on.connect({ account: acme, code: confluence.grant() })
        const choices = (await on.choices({ account: acme, loginId })).json<{ accountName: string, places: { title: string }[] }>()
        expect(choices.accountName).toBe('Acme')
        expect(choices.places.map((place) => place.title)).toEqual(['People', 'Shop'])
        for (const account of [oak, await on.secondTeam(acme)]) {
            expect((await on.choices({ account, loginId })).json()).toMatchObject({ params: { message: 'confluence_not_connected' } })
        }
    })

    it('keeps teams apart, and keeps the sign-in secret', async () => {
        const team = await on.secondTeam(acme)
        await add({ account: team, spaceId: ids.people })
        expect(await on.find({ account: acme, query: 'Ada earns' })).toEqual([])
        expect(await on.find({ account: team, query: 'Ada earns' })).toHaveLength(1)
        expect(JSON.stringify(await databaseConnection().query('SELECT * FROM "vb_library_login"'))).not.toMatch(/access-|refresh-/)
    })

    it('is off without the switch or without our Atlassian app, which only the operator sees', async () => {
        const status = async (): Promise<unknown> => (await on.call({ account: acme, method: 'GET', url: `${LIBRARY}/status` })).json<{ confluence: unknown }>().confluence
        expect(await status()).toMatchObject({ clientId: 'our-atlassian', scope: expect.stringContaining('offline_access') })
        const source = await add()
        await databaseConnection().query('UPDATE "vb_app_login" SET "active" = false')
        expect(await status()).toBeNull()
        vi.stubEnv('AP_VB_CONFLUENCE', 'false')
        confluence.calls.length = 0
        await vbLibraryIndexer(app.log).sync({ sourceId: source.id })
        await look(source)
        expect((await on.call({ account: acme, method: 'POST', url: `${LIBRARY}/connections`, body: { projectId: acme.projectId, kind: 'confluence', code: 'x' } })).statusCode).toBeGreaterThanOrEqual(400)
        expect(confluence.calls).toEqual([])
    })
})

describe('Looking for changes every few minutes', () => {
    it('shows edited and new pages, and asks only for those', async () => {
        const source = await add()
        confluence.edit({ id: ids.returns, text: '<p>Customers get a full refund within 60 days.</p>' })
        confluence.add({ spaceId: ids.shop, title: 'Hours', text: '<p>Closed on Monday.</p>' })
        confluence.add({ spaceId: ids.shop, title: 'Secret plan', text: '<p>Hush.</p>', parentId: ids.board })
        confluence.calls.length = 0
        await look(source)
        expect(confluence.calls.filter((path) => path.endsWith('with text'))).toHaveLength(2)
        expect((await on.find({ account: acme, query: 'full refund' }))[0].text).toContain('60 days')
        expect(await on.titlesOf(source.id)).toEqual(['Couriers', 'Hours', 'Returns'])
        confluence.calls.length = 0
        await look(source)
        expect(confluence.calls.filter((path) => path.endsWith('with text'))).toEqual([])
    })

    it('drops a page that was edited and closed off', async () => {
        const source = await add()
        confluence.edit({ id: ids.returns, text: '<p>Secret refund rules.</p>', restriction: 'VIEW_RESTRICTED' })
        await look(source)
        expect(await on.titlesOf(source.id)).toEqual(['Couriers'])
    })
})

describe('The daily check of Confluence', () => {
    it('reads only what changed, and drops deleted pages', async () => {
        const source = await add()
        confluence.edit({ id: ids.returns, text: '<p>Customers get a full refund within 90 days.</p>' })
        confluence.edit({ id: ids.couriers, status: 'trashed' })
        confluence.calls.length = 0
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 1 })
        expect(confluence.calls.filter((path) => path.endsWith('with text'))).toEqual([`GET pages/${ids.returns} with text`])
        expect((await on.find({ account: acme, query: 'full refund' }))[0].text).toContain('90 days')
    })

    it('drops spaces and sites that are gone', async () => {
        const code = confluence.grant()
        const source = await on.add({ account: acme, code, placeIds: [ids.shop, ids.people].map(confluence.placeOf) })
        expect(source.pages).toBe(3)
        confluence.removeSpace(ids.people)
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', error: 'confluence_some_lost', pages: 2 })
        confluence.removeSite()
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', error: 'confluence_no_access', pages: 0 })
    })

    it('keeps the copy when Confluence has trouble', async () => {
        const source = await add()
        for (const status of [400, 403]) {
            confluence.breakWith(status)
            expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', pages: 2 })
            confluence.breakWith(null)
        }
        confluence.plan({ status: 429, body: {}, headers: { 'retry-after': '0.01' } })
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', error: null, pages: 2 })
    })

    it('renews the sign-in by itself, and removes the copy when access was taken away', async () => {
        const source = await add()
        confluence.signOut({ keepRefresh: true })
        confluence.calls.length = 0
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', error: null })
        expect(confluence.calls.filter((path) => path === 'POST /oauth/token')).toHaveLength(1)
        confluence.signOut()
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', error: 'confluence_sign_in', pages: 0 })
        await on.change({ account: acme, sourceId: source.id, code: confluence.grant(), placeIds: [confluence.placeOf(ids.shop)] })
        expect(await on.settled({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 2 })
        expect(await on.countOf('"vb_library_login"')).toBe(1)
    })

    it('does not punish customers when our own app is misconfigured', async () => {
        const source = await add()
        await databaseConnection().query('UPDATE "vb_app_login" SET "clientSecret" = $1', [JSON.stringify(await encryptUtils.encryptString('wrong'))])
        confluence.signOut({ keepRefresh: true })
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', error: 'confluence_not_set_up', pages: 2 })
    })

    it('says so when there are more pages than fit, and reads long lists to the end', async () => {
        for (let index = 0; index < 260; index++) {
            confluence.add({ spaceId: ids.people, title: `Person ${index}`, text: `<p>Desk ${index}</p>` })
        }
        const source = await add({ spaceId: ids.people })
        expect(source.pages).toBe(261)
        Object.assign(LIBRARY_LIMITS, { pagesPerConfluence: 3 })
        expect(await on.check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', error: 'confluence_too_big', pages: 3 })
    })
})

describe('Changing and disconnecting Confluence', () => {
    it('drops unpicked spaces at once, and everything when disconnected', async () => {
        const source = await on.add({ account: acme, code: confluence.grant(), placeIds: [ids.shop, ids.people].map(confluence.placeOf) })
        expect((await on.change({ account: acme, sourceId: source.id, code: confluence.grant(), placeIds: [confluence.placeOf(ids.people)] })).pages).toBe(1)
        expect(await on.settled({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 1 })
        expect((await on.call({ account: acme, method: 'DELETE', url: `${LIBRARY}/sources/${source.id}` })).statusCode).toBe(StatusCodes.NO_CONTENT)
        for (const table of ['vb_source', 'vb_document', 'vb_piece', 'vb_library_login']) {
            expect(await on.countOf(`"${table}"`), table).toBe(0)
        }
    })

    it('shows our Atlassian app to the operator', async () => {
        const services = await on.call({ account: operator, method: 'GET', url: '/api/v1/vb/app-logins' })
        expect(services.body).toContain('Confluence in Knowledge')
    })
})

describe('Reading Confluence text', () => {
    it('keeps what a person reads, and drops the settings', () => {
        const text = confluenceText.read([
            '<ac:structured-macro ac:name="toc"><ac:parameter ac:name="maxLevel">3</ac:parameter></ac:structured-macro>',
            '<ac:structured-macro ac:name="info"><ac:parameter ac:name="title">Mind &amp; note</ac:parameter><ac:parameter ac:name="icon">false</ac:parameter><ac:rich-text-body><p>Read this first.</p></ac:rich-text-body></ac:structured-macro>',
            '<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">js</ac:parameter><ac:plain-text-body><![CDATA[if (a <b> c) { go() }]]></ac:plain-text-body></ac:structured-macro>',
            '<p>See <ac:link><ri:page ri:content-title="Price list" /></ac:link> and <a href="https://acme.test/desk">the desk</a> on <time datetime="2026-03-01" />.</p>',
            '<table><tbody><tr><td>Desk</td><td>480</td></tr></tbody></table>',
            '<ac:task-list><ac:task><ac:task-id>7</ac:task-id><ac:task-status>complete</ac:task-status><ac:task-body>Call Ada</ac:task-body></ac:task></ac:task-list>',
            '<ac:image><ri:attachment ri:filename="photo.png" /></ac:image>',
        ].join(''))
        expect(text).toContain('Mind & note')
        expect(text).toContain('Read this first.')
        expect(text).toContain('if (a <b> c) { go() }')
        expect(text).toContain('See Price list and the desk (https://acme.test/desk) on 2026-03-01.')
        expect(text).toContain('Desk | 480')
        expect(text).toContain('[x] Call Ada')
        expect(text).not.toMatch(/maxLevel|false|js|photo|7/)
    })
})

async function add({ account = acme, spaceId = ids.shop }: { account?: Account, spaceId?: string } = {}): Promise<Source> {
    return on.add({ account, code: confluence.grant(), placeIds: [confluence.placeOf(spaceId)] })
}

async function look(source: Source): Promise<void> {
    await vbLibraryIndexer(app.log).applyChange({ sourceId: source.id, change: { type: 'recent' } })
}
