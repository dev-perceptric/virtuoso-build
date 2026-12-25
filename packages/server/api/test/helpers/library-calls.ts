import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { vbLibraryIndexer } from '../../src/app/vb/library/library-indexer'

export const LIBRARY = '/api/v1/vb/library'
export const WAIT = { timeout: 15_000, interval: 50 }

export const libraryCalls = ({ app, kind }: { app: FastifyInstance, kind: 'github' | 'confluence' }) => ({
    async call({ account, method, url, body }: { account: Account, method: 'GET' | 'POST' | 'DELETE', url: string, body?: Record<string, unknown> }) {
        return app.inject({ method, url, headers: { authorization: `Bearer ${account.token}` }, ...(body === undefined ? {} : { body }) })
    },
    async signUp(email: string): Promise<Account> {
        const response = await app.inject({
            method: 'POST',
            url: '/api/v1/authentication/sign-up',
            body: { email, password: 'Password1234!', firstName: 'Test', lastName: 'Person', trackEvents: false, newsLetter: false },
        })
        expect(response.statusCode, response.body).toBe(StatusCodes.OK)
        return response.json<Account>()
    },
    async connect({ account, code }: { account: Account, code: string }): Promise<string> {
        const response = await this.call({ account, method: 'POST', url: `${LIBRARY}/connections`, body: { projectId: account.projectId, kind, code } })
        expect(response.statusCode, response.body).toBe(StatusCodes.OK)
        return response.json<{ id: string }>().id
    },
    async choices({ account, loginId, sourceId }: { account: Account, loginId: string, sourceId?: string }) {
        return this.call({ account, method: 'POST', url: `${LIBRARY}/connections/choices`, body: { projectId: account.projectId, kind, loginId, sourceId } })
    },
    async add({ account, code, placeIds }: { account: Account, code: string, placeIds: string[] }): Promise<Source> {
        const loginId = await this.connect({ account, code })
        const response = await this.addWith({ account, loginId, placeIds })
        expect(response.statusCode, response.body).toBe(StatusCodes.CREATED)
        return this.settled({ account, sourceId: response.json<Source>().id })
    },
    async addWith({ account, loginId, placeIds }: { account: Account, loginId: string, placeIds: string[] }) {
        return this.call({ account, method: 'POST', url: `${LIBRARY}/sources/connected`, body: { projectId: account.projectId, kind, loginId, placeIds, name: 'Handbook', scope: 'team' } })
    },
    async change({ account, sourceId, code, placeIds }: { account: Account, sourceId: string, code: string, placeIds: string[] }): Promise<Source> {
        const loginId = await this.connect({ account, code })
        const response = await this.call({ account, method: 'POST', url: `${LIBRARY}/sources/${sourceId}/connection`, body: { loginId, placeIds } })
        expect(response.statusCode, response.body).toBe(StatusCodes.OK)
        return response.json<Source>()
    },
    async check({ account, sourceId }: { account: Account, sourceId: string }): Promise<Source> {
        await vi.waitFor(async () => {
            await vbLibraryIndexer(app.log).sync({ sourceId })
            expect(await this.countOf(`"vb_source" WHERE "id" = '${sourceId}' AND "status" IN ('ready', 'failed')`)).toBe(1)
        }, WAIT)
        return this.settled({ account, sourceId })
    },
    async settled({ account, sourceId }: { account: Account, sourceId: string }): Promise<Source> {
        return vi.waitFor(async () => {
            const source = (await this.sourcesOf(account)).find((candidate) => candidate.id === sourceId)
            expect(['ready', 'failed']).toContain(source?.status)
            if (source === undefined) {
                throw new Error('The source is gone')
            }
            return source
        }, WAIT)
    },
    async sourcesOf(account: Account): Promise<Source[]> {
        return (await this.call({ account, method: 'GET', url: `${LIBRARY}/sources?projectId=${account.projectId}` })).json<Source[]>()
    },
    async titlesOf(sourceId: string): Promise<string[]> {
        const rows: { title: string }[] = await databaseConnection().query('SELECT "title" FROM "vb_document" WHERE "sourceId" = $1', [sourceId])
        return rows.map((row) => row.title).sort()
    },
    async find({ account, query }: { account: Account, query: string }): Promise<Match[]> {
        const response = await this.call({ account, method: 'POST', url: `${LIBRARY}/find`, body: { projectId: account.projectId, query } })
        expect(response.statusCode, response.body).toBe(StatusCodes.OK)
        return response.json<Match[]>()
    },
    async countOf(from: string): Promise<number> {
        const [{ count }] = await databaseConnection().query(`SELECT COUNT(*) AS "count" FROM ${from}`)
        return Number(count)
    },
    async secondTeam(account: Account): Promise<Account> {
        const response = await this.call({ account, method: 'POST', url: '/api/v1/projects', body: { displayName: 'Second team' } })
        expect(response.statusCode, response.body).toBe(StatusCodes.CREATED)
        return { ...account, projectId: response.json<{ id: string }>().id }
    },
})

export type LibraryCalls = ReturnType<typeof libraryCalls>
export type Account = { id: string, token: string, projectId: string, platformId: string }
export type Source = { id: string, status: string, error: string | null, pages: number, name: string, kind: string, refresh: string }
export type Match = { title: string, text: string, heading: string, url: string | null, kind: string, sourceName: string }
