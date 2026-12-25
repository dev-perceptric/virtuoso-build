import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { encryptUtils } from '../../src/app/helper/encryption'
import { vbLibraryIndexer } from '../../src/app/vb/library/library-indexer'
import { vbLibraryQueue } from '../../src/app/vb/library/library-queue'
import { LIBRARY_LIMITS } from '../../src/app/vb/library/library-settings'
import { notionHttp } from '../../src/app/vb/library/notion/notion-api'
import { notionText } from '../../src/app/vb/library/notion/notion-text'
import { FakeNotion, fakeNotion } from '../helpers/fake-notion'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const LIBRARY = '/api/v1/vb/library'
const EVENTS = `${LIBRARY}/notion/events/notion-app`
const HOOK_TOKEN = 'secret_from_notion'
const WAIT = { timeout: 15_000, interval: 50 }
const { notionPauseMs, pagesPerNotion } = LIBRARY_LIMITS

let app: FastifyInstance
let notion: FakeNotion
let operator: Account
let acme: Account
let oak: Account
let ids: { handbook: string, returns: string, deep: string, salaries: string, prices: string, desk: string }

beforeAll(async () => {
    Object.entries({
        AP_VB_WEB_URL: '',
        AP_ALLOW_OPEN_SIGN_UP: 'true',
        AP_VB_COMPANY_SPACES: 'true',
        AP_VB_LIBRARY: 'true',
        AP_VB_NOTION: 'true',
    }).forEach(([name, value]) => vi.stubEnv(name, value))
    app = await setupTestEnvironment({ fresh: true })
    operator = await signUp('operator@vb.test')
    acme = await signUp('ada@acme.test')
    oak = await signUp('maya@oak.test')
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    vi.unstubAllEnvs()
})

beforeEach(async () => {
    vi.stubEnv('AP_VB_NOTION', 'true')
    Object.assign(LIBRARY_LIMITS, { notionPauseMs: 0, pagesPerNotion })
    await databaseConnection().query('DELETE FROM "vb_notion_login"')
    await databaseConnection().query('DELETE FROM "vb_source"')
    await databaseConnection().query('DELETE FROM "vb_app_login"')
    await saveApp()
    notion = fakeNotion()
    vi.spyOn(notionHttp, 'send').mockImplementation((request) => notion.answer(request))
    const handbook = notion.add({ title: 'Operations handbook', markdown: 'How we work every day.' })
    const returns = notion.add({ title: 'Returns', parentId: handbook, markdown: '# Damaged goods\nCustomers get a **full refund** within 30 days.' })
    const deep = notion.add({ title: 'Courier list', parentId: returns, blockId: 'block-in-a-column', unlisted: true, markdown: 'Swift Couriers pick up on Tuesday.' })
    const prices = notion.add({ title: 'Price list', parentId: handbook, type: 'data_source' })
    const desk = notion.add({ title: 'Oak desk', parentId: prices, properties: { Price: { type: 'number', number: 480 }, Stock: { type: 'select', select: { name: 'Low' } } } })
    const salaries = notion.add({ title: 'Salaries', markdown: 'Ada earns ninety thousand.' })
    ids = { handbook, returns, deep, salaries, prices, desk }
})

afterEach(() => {
    vi.restoreAllMocks()
    Object.assign(LIBRARY_LIMITS, { notionPauseMs, pagesPerNotion })
})

describe('Connecting Notion', () => {
    it('reads the picked pages with everything below them, and finds the right one', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        expect(source).toMatchObject({ kind: 'notion', name: 'Handbook', status: 'ready', error: null, refresh: 'daily', pages: 5 })
        expect((await titlesOf(source.id))).toEqual(['Courier list', 'Oak desk', 'Operations handbook', 'Price list', 'Returns'])
        const [best] = await find({ account: acme, query: 'refund for damaged goods' })
        expect(best).toMatchObject({ title: 'Returns', kind: 'notion', sourceName: 'Handbook', heading: 'Returns > Damaged goods' })
        expect(best.text).toContain('Customers get a full refund within 30 days.')
        expect(best.url).toContain('https://www.notion.so/Returns-')
        expect((await find({ account: acme, query: 'oak desk price' })).map((match) => match.text).join()).toContain('Price: 480')
        expect(await find({ account: acme, query: 'salaries' })).toEqual([])
    })

    it('offers only the top pages to choose from', async () => {
        const loginId = await connect({ account: acme, pageIds: [ids.handbook, ids.salaries] })
        const choices = await choicesOf({ account: acme, loginId })
        expect(choices).toMatchObject({ workspaceName: 'Acme', chosen: [], isCutOff: false })
        expect(choices.pages.map((page) => page.title)).toEqual(['Operations handbook', 'Salaries'])
    })

    it('never lets pages picked for one team reach another team of the same person', async () => {
        const team = await secondTeam(acme)
        const first = await addNotion({ account: acme, pageIds: [ids.handbook] })
        const second = await addNotion({ account: team, pageIds: [ids.salaries] })
        expect(await titlesOf(second.id)).toEqual(['Salaries'])
        await readAgain({ account: acme, sourceId: first.id })
        expect(await titlesOf(first.id)).not.toContain('Salaries')
        expect(await find({ account: acme, query: 'Ada earns' })).toEqual([])
        expect((await find({ account: team, query: 'Ada earns' })).map((match) => match.title)).toEqual(['Salaries'])
    })

    it('lets nobody else use a sign-in, or see the pages of the person who connected', async () => {
        const loginId = await connect({ account: acme, pageIds: [ids.handbook, ids.salaries] })
        const team = await secondTeam(acme)
        const body = { loginId, pageIds: [ids.salaries], name: 'Mine now', scope: 'team' }
        for (const account of [oak, team]) {
            expect((await call({ account, method: 'POST', url: `${LIBRARY}/notion/choices`, body: { projectId: account.projectId, loginId } })).json()).toMatchObject({ params: { message: 'notion_not_connected' } })
            expect((await call({ account, method: 'POST', url: `${LIBRARY}/sources/notion`, body: { ...body, projectId: account.projectId } })).json()).toMatchObject({ params: { message: 'notion_not_connected' } })
        }
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        await databaseConnection().query('UPDATE "vb_notion_login" SET "userId" = $1 WHERE "sourceId" = $2', [oak.id, source.id])
        expect((await call({ account: acme, method: 'POST', url: `${LIBRARY}/sources/${source.id}/notion/choices`, body: {} })).statusCode).toBe(StatusCodes.FORBIDDEN)
        expect((await call({ account: acme, method: 'GET', url: `${LIBRARY}/sources/${source.id}/notion` })).json()).toMatchObject({ isMine: false, pages: [{ title: 'Operations handbook' }] })
    })

    it('keeps the sign-in secret and says what went wrong', async () => {
        await addNotion({ account: acme, pageIds: [ids.handbook] })
        expect(JSON.stringify(await databaseConnection().query('SELECT * FROM "vb_notion_login"'))).not.toContain('access-')
        const wrongCode = await call({ account: acme, method: 'POST', url: `${LIBRARY}/notion/connect`, body: { projectId: acme.projectId, code: 'made-up' } })
        expect(wrongCode.json()).toMatchObject({ params: { message: 'notion_not_connected' } })
        const loginId = await connect({ account: acme, pageIds: [ids.handbook] })
        const nothing = await call({ account: acme, method: 'POST', url: `${LIBRARY}/sources/notion`, body: { projectId: acme.projectId, loginId, pageIds: [ids.salaries], name: 'X', scope: 'team' } })
        expect(nothing.json()).toMatchObject({ params: { message: 'nothing_chosen' } })
    })

    it('is off without the switch or without our Notion app', async () => {
        const status = async (): Promise<unknown> => (await call({ account: acme, method: 'GET', url: `${LIBRARY}/status` })).json<{ notion: unknown }>().notion
        expect(await status()).toEqual({ clientId: 'our-notion', isLive: false })
        await databaseConnection().query('UPDATE "vb_app_login" SET "active" = false')
        expect(await status()).toBeNull()
        vi.stubEnv('AP_VB_NOTION', 'false')
        expect((await call({ account: acme, method: 'POST', url: `${LIBRARY}/notion/connect`, body: { projectId: acme.projectId, code: 'x' } })).statusCode).toBeGreaterThanOrEqual(400)
        expect(notion.calls).toEqual([])
    })
})

describe('The daily check', () => {
    it('reads only what changed', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        notion.edit(ids.returns, { markdown: 'Customers get a full refund within 60 days.' })
        notion.calls.length = 0
        await check({ account: acme, sourceId: source.id })
        expect(notion.calls.filter((path) => path.endsWith('/markdown'))).toEqual([`GET pages/${ids.returns}/markdown`])
        expect((await find({ account: acme, query: 'full refund' }))[0].text).toContain('60 days')
        expect(await titlesOf(source.id)).toHaveLength(5)
    })

    it('drops deleted, unshared and moved-out pages with everything below them', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook, ids.salaries] })
        expect(await titlesOf(source.id)).toHaveLength(6)
        notion.edit(ids.returns, { trashed: true })
        notion.unshare({ pageId: ids.salaries })
        await check({ account: acme, sourceId: source.id })
        expect(await titlesOf(source.id)).toEqual(['Oak desk', 'Operations handbook', 'Price list'])
        const elsewhere = notion.add({ title: 'Private notes' })
        notion.edit(ids.prices, { parentId: elsewhere })
        await check({ account: acme, sourceId: source.id })
        expect(await titlesOf(source.id)).toEqual(['Operations handbook'])
        expect(await find({ account: acme, query: 'refund couriers salaries desk' })).toEqual([])
    })

    it('finishes when the search still lists a page that is gone', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        notion.letSearchFallBehind()
        notion.edit(ids.deep, { trashed: true })
        expect(await check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 4 })
        expect(notion.calls.length).toBeLessThan(60)
    })

    it('keeps the copy when Notion has trouble, and never takes trouble for a deleted page', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        for (const status of [400, 403]) {
            notion.breakWith(status)
            expect(await check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', pages: 5 })
            notion.breakWith(null)
        }
        notion.plan({ status: 429, body: { code: 'rate_limited' }, retryAfter: 0.01 }, { status: 529, body: {}, retryAfter: 0.01 })
        expect(await check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', error: null, pages: 5 })
    })

    it('gets a new token by itself, once for all sources of the same sign-in', async () => {
        const team = await secondTeam(acme)
        const first = await addNotion({ account: acme, pageIds: [ids.handbook] })
        const second = await addNotion({ account: team, pageIds: [ids.salaries] })
        notion.signOut({ keepRefresh: true })
        notion.calls.length = 0
        const both = [() => check({ account: acme, sourceId: first.id }), () => check({ account: team, sourceId: second.id })]
        if (process.env.AP_DB_TYPE === 'POSTGRES') {
            await Promise.all(both.map((start) => start()))
        }
        else {
            await both[0]()
            await both[1]()
        }
        expect(notion.calls.filter((path) => path === 'POST oauth/token')).toHaveLength(1)
        expect((await sourcesOf(acme))[0]).toMatchObject({ status: 'ready', error: null })
        expect((await sourcesOf(team))[0]).toMatchObject({ status: 'ready', error: null })
    })

    it('removes the copy when access was taken away in Notion, and reads again after connecting again', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        notion.signOut()
        expect(await check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', error: 'notion_sign_in', pages: 0 })
        const loginId = await connect({ account: acme, pageIds: [ids.handbook] })
        const changed = await call({ account: acme, method: 'POST', url: `${LIBRARY}/sources/${source.id}/notion`, body: { loginId, pageIds: [ids.handbook] } })
        expect(changed.statusCode, changed.body).toBe(StatusCodes.OK)
        expect(await settled({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 5 })
        expect(await countOf('"vb_notion_login"')).toBe(1)
    })

    it('does not punish customers when our own Notion app is misconfigured', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        await databaseConnection().query('UPDATE "vb_app_login" SET "clientSecret" = $1', [await encryptUtils.encryptString('wrong')])
        notion.signOut({ keepRefresh: true })
        expect(await check({ account: acme, sourceId: source.id })).toMatchObject({ status: 'failed', error: 'notion_not_set_up', pages: 5 })
    })

    it('goes on where it stopped after a restart', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        await databaseConnection().query('DELETE FROM "vb_document" WHERE "externalId" <> $1', [ids.handbook])
        await databaseConnection().query('UPDATE "vb_document" SET "editedAt" = NULL')
        let answered = 0
        await vbLibraryIndexer(app.log).sync({ sourceId: source.id, isStopping: () => ++answered > 2 })
        expect((await sourcesOf(acme))[0]).toMatchObject({ status: 'waiting', pages: 2 })
        notion.calls.length = 0
        await vbLibraryQueue(app.log).add({ sourceId: source.id })
        expect(await settled({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 5 })
        expect(notion.calls).not.toContain(`GET pages/${ids.handbook}/markdown`)
    })

    it('says so when there are more pages than fit', async () => {
        Object.assign(LIBRARY_LIMITS, { pagesPerNotion: 3 })
        expect(await addNotion({ account: acme, pageIds: [ids.handbook] })).toMatchObject({ status: 'ready', error: 'notion_too_big', pages: 3 })
    })

    it('reads tables with more rows than one answer holds', async () => {
        for (let row = 0; row < 130; row++) {
            notion.add({ title: `Chair ${row}`, parentId: ids.prices })
        }
        expect((await addNotion({ account: acme, pageIds: [ids.handbook] })).pages).toBe(135)
    })
})

describe('Changes that Notion tells us about', () => {
    it('shows new text shortly after a page was edited', async () => {
        const source = await liveSource()
        notion.edit(ids.returns, { markdown: 'Customers get a full refund within 90 days.' })
        expect((await send({ type: 'page.content_updated', id: ids.returns })).statusCode).toBe(StatusCodes.OK)
        await vi.waitFor(async () => expect((await find({ account: acme, query: 'full refund' }))[0].text).toContain('90 days'), WAIT)
        expect(await titlesOf(source.id)).toHaveLength(5)
    })

    it('adds new pages and drops deleted ones right away', async () => {
        const source = await liveSource()
        const added = notion.add({ title: 'Holiday hours', parentId: ids.handbook, markdown: 'Closed on Monday.' })
        await send({ type: 'page.created', id: added })
        await vi.waitFor(async () => expect(await titlesOf(source.id)).toContain('Holiday hours'), WAIT)
        notion.edit(ids.returns, { trashed: true })
        await send({ type: 'page.deleted', id: ids.returns })
        await vi.waitFor(async () => expect(await titlesOf(source.id)).toEqual(['Holiday hours', 'Oak desk', 'Operations handbook', 'Price list']), WAIT)
    })

    it('takes nothing from a page that was not picked', async () => {
        const source = await liveSource()
        const addChange = vi.spyOn(vbLibraryIndexer(app.log), 'applyChange')
        notion.edit(ids.salaries, { markdown: 'Everyone earns more.' })
        expect((await send({ type: 'page.content_updated', id: ids.salaries })).statusCode).toBe(StatusCodes.OK)
        await vbLibraryIndexer(app.log).applyChange({ sourceId: source.id, change: { id: ids.salaries, type: 'page', parentId: ids.handbook } })
        expect(addChange).not.toHaveBeenCalled()
        expect(await titlesOf(source.id)).not.toContain('Salaries')
    })

    it('refuses events that Notion did not sign, before doing any work', async () => {
        await liveSource()
        const add = vi.spyOn(databaseConnection(), 'query')
        const body = notion.event({ type: 'page.content_updated', id: ids.returns })
        for (const signature of ['', 'sha256=00', notion.sign({ body, token: 'guess' }), notion.sign({ body: `${body} `, token: HOOK_TOKEN })]) {
            expect((await post({ url: EVENTS, body, signature })).statusCode).toBe(StatusCodes.UNAUTHORIZED)
        }
        expect((await post({ url: `${LIBRARY}/notion/events/unknown`, body, signature: notion.sign({ body, token: HOOK_TOKEN }) })).statusCode).toBe(StatusCodes.UNAUTHORIZED)
        expect(add).not.toHaveBeenCalled()
    })

    it('shows the operator the code, and accepts no second code once it works', async () => {
        const setup = async (account: Account) => call({ account, method: 'GET', url: `${LIBRARY}/notion/events-setup` })
        expect((await setup(acme)).statusCode).toBeGreaterThanOrEqual(400)
        expect((await setup(operator)).json()).toMatchObject({ setup: { address: expect.stringContaining('/api/v1/vb/library/notion/events/notion-app'), code: null, isLive: false } })
        await liveSource()
        expect((await setup(operator)).json()).toMatchObject({ setup: { code: null, isLive: true, lastEventAt: expect.any(String) } })
        expect((await post({ url: EVENTS, body: JSON.stringify({ verification_token: 'from-an-attacker' }), signature: '' })).statusCode).toBe(StatusCodes.UNAUTHORIZED)
        const again = await call({ account: operator, method: 'POST', url: `${LIBRARY}/notion/events-setup/start-over`, body: {} })
        expect(again.json()).toMatchObject({ setup: { code: null, isLive: false } })
    })

    it('never puts older text over newer text', async () => {
        const source = await liveSource()
        let release = (): void => undefined
        const held = new Promise<void>((resolve) => {
            release = resolve
        })
        notion.edit(ids.returns, { markdown: 'Old answer: 40 days.' })
        const old = await notion.answer({ method: 'GET', path: `pages/${ids.returns}/markdown`, headers: { Authorization: 'Bearer access-1' } })
        let isFirst = true
        vi.spyOn(notionHttp, 'send').mockImplementation(async (request) => {
            if (request.path === `pages/${ids.returns}/markdown` && isFirst) {
                isFirst = false
                await held
                return old
            }
            return notion.answer(request)
        })
        const slow = vbLibraryIndexer(app.log).sync({ sourceId: source.id })
        await vi.waitFor(() => expect(isFirst).toBe(false), WAIT)
        notion.edit(ids.returns, { markdown: 'New answer: 90 days.' })
        await send({ type: 'page.content_updated', id: ids.returns })
        await vi.waitFor(async () => expect((await find({ account: acme, query: 'answer days' }))[0].text).toContain('90 days'), WAIT)
        release()
        await slow
        expect((await find({ account: acme, query: 'answer days' }))[0].text).toContain('90 days')
    })
})

describe('Changing and disconnecting', () => {
    it('drops unpicked pages at once, and reads newly picked ones', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook, ids.salaries] })
        const choices = await call({ account: acme, method: 'POST', url: `${LIBRARY}/sources/${source.id}/notion/choices`, body: {} })
        expect(choices.json<Choices>().chosen.sort()).toEqual([ids.handbook, ids.salaries].sort())
        notion.beforeAnswer(async (request) => request === 'POST search' ? undefined : new Promise((resolve) => setTimeout(resolve, 100)))
        const changed = await call({ account: acme, method: 'POST', url: `${LIBRARY}/sources/${source.id}/notion`, body: { pageIds: [ids.salaries] } })
        expect(changed.json()).toMatchObject({ pages: 1 })
        expect(await titlesOf(source.id)).toEqual(['Salaries'])
        expect(await settled({ account: acme, sourceId: source.id })).toMatchObject({ status: 'ready', pages: 1 })
    })

    it('removes the whole copy and the sign-in', async () => {
        const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
        expect(await countOf('"vb_piece"')).toBeGreaterThan(0)
        expect((await call({ account: acme, method: 'DELETE', url: `${LIBRARY}/sources/${source.id}` })).statusCode).toBe(StatusCodes.NO_CONTENT)
        for (const table of ['vb_source', 'vb_document', 'vb_piece', 'vb_notion_login']) {
            expect(await countOf(`"${table}"`), table).toBe(0)
        }
        expect(await find({ account: acme, query: 'full refund' })).toEqual([])
    })

    it('forgets a sign-in that was never finished', async () => {
        await connect({ account: acme, pageIds: [ids.handbook] })
        await vbLibraryQueue(app.log).sweep()
        expect(await countOf('"vb_notion_login"')).toBe(1)
        await databaseConnection().query('UPDATE "vb_notion_login" SET "created" = now() - interval \'2 hours\'')
        await vbLibraryQueue(app.log).sweep()
        expect(await countOf('"vb_notion_login"')).toBe(0)
    })
})

describe('Reading Notion text', () => {
    it('keeps what a person reads, and drops the marks', () => {
        const { text, children } = notionText.read([
            '# Returns {color="red"}',
            'Call **Ada** at 5 \\* 3 or <b>write</b> to [the desk](https://acme.test/desk).',
            '<columns>\n\t<column>\n\t\tLeft side\n\t</column>\n</columns>',
            '![Photo](https://files.test/x.png?X-Amz-Signature=abc)',
            '<table>\n<tr>\n<td>Desk</td>\n<td>480</td>\n</tr>\n</table>',
            '```\nif (a <b> c) { **x** }\n```',
            'Write a \\<page> tag',
            '<page url="https://www.notion.so/Sub-0123456789abcdef0123456789abcdef">Sub page</page>',
            '<page url="https://www.notion.so/Two-1123456789abcdef0123456789abcdef">Second</page>',
        ].join('\n'))
        expect(text).toContain('# Returns\nCall Ada at 5 * 3 or write to the desk (https://acme.test/desk).')
        expect(text).toContain('Left side')
        expect(text).not.toContain('Amz')
        expect(text).toContain('Desk | 480')
        expect(text).toContain('if (a <b> c) { **x** }')
        expect(text).toContain('Write a <page> tag')
        expect(text).toContain('- Sub page\n- Second')
        expect(children).toEqual([{ id: '01234567-89ab-cdef-0123-456789abcdef', type: 'page' }, { id: '11234567-89ab-cdef-0123-456789abcdef', type: 'page' }])
    })
})

async function liveSource(): Promise<Source> {
    const source = await addNotion({ account: acme, pageIds: [ids.handbook] })
    expect((await post({ url: EVENTS, body: JSON.stringify({ verification_token: HOOK_TOKEN }), signature: '' })).statusCode).toBe(StatusCodes.OK)
    expect((await send({ type: 'page.locked', id: ids.salaries })).statusCode).toBe(StatusCodes.OK)
    return source
}

async function send({ type, id }: { type: string, id: string }) {
    const body = notion.event({ type, id })
    return post({ url: EVENTS, body, signature: notion.sign({ body, token: HOOK_TOKEN }) })
}

async function post({ url, body, signature }: { url: string, body: string, signature: string }) {
    return app.inject({ method: 'POST', url, headers: { 'content-type': 'application/json', 'x-notion-signature': signature }, payload: body })
}

async function connect({ account, pageIds }: { account: Account, pageIds: string[] }): Promise<string> {
    const code = notion.grant({ pageIds })
    const response = await call({ account, method: 'POST', url: `${LIBRARY}/notion/connect`, body: { projectId: account.projectId, code } })
    expect(response.statusCode, response.body).toBe(StatusCodes.OK)
    return response.json<{ id: string }>().id
}

async function choicesOf({ account, loginId }: { account: Account, loginId: string }): Promise<Choices> {
    const response = await call({ account, method: 'POST', url: `${LIBRARY}/notion/choices`, body: { projectId: account.projectId, loginId } })
    expect(response.statusCode, response.body).toBe(StatusCodes.OK)
    return response.json<Choices>()
}

async function addNotion({ account, pageIds }: { account: Account, pageIds: string[] }): Promise<Source> {
    const loginId = await connect({ account, pageIds })
    const response = await call({ account, method: 'POST', url: `${LIBRARY}/sources/notion`, body: { projectId: account.projectId, loginId, pageIds, name: 'Handbook', scope: 'team' } })
    expect(response.statusCode, response.body).toBe(StatusCodes.CREATED)
    return settled({ account, sourceId: response.json<Source>().id })
}

async function check({ account, sourceId }: { account: Account, sourceId: string }): Promise<Source> {
    await vi.waitFor(async () => {
        await vbLibraryIndexer(app.log).sync({ sourceId })
        expect(await countOf(`"vb_source" WHERE "id" = '${sourceId}' AND "status" IN ('ready', 'failed')`)).toBe(1)
    }, WAIT)
    return settled({ account, sourceId })
}

async function readAgain({ account, sourceId }: { account: Account, sourceId: string }): Promise<Source> {
    await call({ account, method: 'POST', url: `${LIBRARY}/sources/${sourceId}/read-again`, body: {} })
    return check({ account, sourceId })
}

async function settled({ account, sourceId }: { account: Account, sourceId: string }): Promise<Source> {
    return vi.waitFor(async () => {
        const source = (await sourcesOf(account)).find((candidate) => candidate.id === sourceId)
        expect(['ready', 'failed']).toContain(source?.status)
        if (source === undefined) {
            throw new Error('The source is gone')
        }
        return source
    }, WAIT)
}

async function sourcesOf(account: Account): Promise<Source[]> {
    return (await call({ account, method: 'GET', url: `${LIBRARY}/sources?projectId=${account.projectId}` })).json<Source[]>()
}

async function titlesOf(sourceId: string): Promise<string[]> {
    const rows: { title: string }[] = await databaseConnection().query('SELECT "title" FROM "vb_document" WHERE "sourceId" = $1 ORDER BY "title"', [sourceId])
    return rows.map((row) => row.title)
}

async function find({ account, query }: { account: Account, query: string }): Promise<Match[]> {
    const response = await call({ account, method: 'POST', url: `${LIBRARY}/find`, body: { projectId: account.projectId, query } })
    expect(response.statusCode, response.body).toBe(StatusCodes.OK)
    return response.json<Match[]>()
}

async function countOf(from: string): Promise<number> {
    const [{ count }] = await databaseConnection().query(`SELECT COUNT(*) AS "count" FROM ${from}`)
    return Number(count)
}

async function secondTeam(account: Account): Promise<Account> {
    const response = await call({ account, method: 'POST', url: '/api/v1/projects', body: { displayName: 'Second team' } })
    expect(response.statusCode, response.body).toBe(StatusCodes.CREATED)
    return { ...account, projectId: response.json<{ id: string }>().id }
}

async function saveApp(): Promise<void> {
    const secret = JSON.stringify(await encryptUtils.encryptString('our-secret'))
    await databaseConnection().query('INSERT INTO "vb_app_login" ("id", "tokenHost", "clientId", "clientSecret", "active") VALUES (\'notion-app\', \'api.notion.com\', \'our-notion\', $1, true)', [secret])
}

async function call({ account, method, url, body }: { account: Account, method: 'GET' | 'POST' | 'DELETE', url: string, body?: Record<string, unknown> }) {
    return app.inject({ method, url, headers: { authorization: `Bearer ${account.token}` }, ...(body === undefined ? {} : { body }) })
}

async function signUp(email: string): Promise<Account> {
    const response = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: 'Password1234!', firstName: 'Test', lastName: 'Person', trackEvents: false, newsLetter: false },
    })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return response.json<Account>()
}

type Account = { id: string, token: string, projectId: string, platformId: string }
type Source = { id: string, status: string, error: string | null, pages: number, name: string, kind: string }
type Match = { title: string, text: string, heading: string, url: string | null, kind: string, sourceName: string }
type Choices = { workspaceName: string, pages: { id: string, title: string }[], chosen: string[], isCutOff: boolean }
