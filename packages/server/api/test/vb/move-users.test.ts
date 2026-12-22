import { apId } from '@activepieces/core-utils'
import { WorkerJobType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { Move, QueryFn, SkipReason, vbUserMove } from '../../scripts/vb-user-move'
import { databaseConnection } from '../../src/app/database/database-connection'
import { encryptUtils } from '../../src/app/helper/encryption'
import { companySpaces } from '../../src/app/vb/companies/company-spaces'
import { setupTestEnvironment } from '../helpers/test-setup'

const PASSWORD = 'Password1234!'
const SETUP_TIMEOUT_MS = 120_000
const TABLES_WITHOUT_CUSTOMER_ROWS = ['ai_usage_5m', 'ai_usage_copy_cursor']

let app: FastifyInstance
let operator: Account
let ada: Account
let bob: Account
let carol: Account
let dave: Account
let erin: Account
let adaFlowId: string
let adaMove: Move

beforeAll(async () => {
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    delete process.env.AP_VB_COMPANY_SPACES
    app = await setupTestEnvironment({ fresh: true })
    operator = await signUp('operator@vb.test')
    ada = await signUp('ada@acme-tools.test')
    bob = await signUp('bob@bob.test')
    carol = await signUp('carol@carol.test')
    dave = await signUp('dave@dave.test')
    erin = await signUp('erin@erin.test')
    adaFlowId = await createFlow(ada)
    await saveConnection({ externalId: 'ada-key', projectIds: [ada.projectId] })
    await saveConnection({ externalId: 'shared-key', projectIds: [carol.projectId, operator.projectId] })
    await query({ sql: 'UPDATE "user" SET "externalId" = $1 WHERE "id" = $2', params: ['usr_managed', dave.id] })
    const [role] = await query({ sql: 'SELECT "id" FROM "project_role" WHERE "name" = \'Editor\'', params: [] })
    await query({ sql: 'INSERT INTO "project_member" ("id", "platformId", "userId", "projectId", "projectRoleId") VALUES ($1, $2, $3, $4, $5)', params: [apId(), operator.platformId, bob.id, operator.projectId, role.id] })
    const privateFlowId = await createFlow(erin)
    await query({ sql: 'INSERT INTO "piece_metadata" ("id", "name", "authors", "displayName", "logoUrl", "platformId", "version", "minimumSupportedRelease", "maximumSupportedRelease", "actions", "triggers", "pieceType", "packageType") VALUES ($1, \'piece-private\', \'{}\', \'Private\', \'x\', $2, \'0.0.1\', \'0.0.0\', \'9.9.9\', \'{}\', \'{}\', \'CUSTOM\', \'REGISTRY\')', params: [apId(), operator.platformId] })
    await query({ sql: 'UPDATE "flow_version" SET "trigger" = \'{"type":"PIECE_TRIGGER","settings":{"pieceName":"piece-private"}}\'::jsonb WHERE "flowId" = $1', params: [privateFlowId] })
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    delete process.env.AP_ALLOW_OPEN_SIGN_UP
    delete process.env.AP_VB_COMPANY_SPACES
})

describe('moving existing users into their own company', () => {
    it('covers every table that stores both a company and a project', async () => {
        const rows = await query({
            sql: `SELECT a.table_name AS name FROM information_schema.columns a
                  JOIN information_schema.columns b ON b.table_name = a.table_name AND b.table_schema = a.table_schema AND b.column_name = 'projectId'
                  WHERE a.column_name = 'platformId' AND a.table_schema = 'public'`,
            params: [],
        })
        const missing = rows.map((row) => String(row.name)).filter((name) => ![...vbUserMove.TABLES_WITH_PROJECT, ...TABLES_WITHOUT_CUSTOMER_ROWS].includes(name))
        expect(missing).toEqual([])
    })

    it('plans who moves and says why the others stay', async () => {
        const plan = await vbUserMove.plan({ query })
        expect(plan.operatorPlatformId).toBe(operator.platformId)
        expect(plan.moves).toHaveLength(1)
        expect(plan.moves[0]).toMatchObject({ email: 'ada@acme-tools.test', companyName: 'Acme Tools', projectIds: [ada.projectId], flows: 1, connections: 1 })
        expect(Object.fromEntries(plan.skipped.map((skip) => [skip.email, skip.reason]))).toEqual({
            'bob@bob.test': SkipReason.SHARES_A_PROJECT,
            'carol@carol.test': SkipReason.SHARES_A_CONNECTION,
            'dave@dave.test': SkipReason.MANAGED_ELSEWHERE,
            'erin@erin.test': SkipReason.USES_A_PRIVATE_APP,
        })
        adaMove = plan.moves[0]
        const [user] = await query({ sql: 'SELECT "platformId" FROM "user" WHERE "id" = $1', params: [ada.id] })
        expect(user.platformId).toBe(operator.platformId)
    })

    it('moves the person with the same project, flow and connection', async () => {
        const moved = await databaseConnection().transaction((manager) => vbUserMove.movePerson({ query: ({ sql, params }) => manager.query(sql, params), move: adaMove, operatorPlatformId: operator.platformId }))
        process.env.AP_VB_COMPANY_SPACES = 'true'
        const signedIn = await signIn('ada@acme-tools.test')
        expect(signedIn).toMatchObject({ id: ada.id, platformId: moved?.platformId, projectId: ada.projectId, platformRole: 'ADMIN' })
        const flow = await get({ account: signedIn, url: `/api/v1/flows/${adaFlowId}` })
        expect(flow.statusCode).toBe(StatusCodes.OK)
        const connections = await get({ account: signedIn, url: `/api/v1/app-connections?projectId=${ada.projectId}` })
        expect(connections.body).toContain('ada-key')
        const company = await get({ account: signedIn, url: `/api/v1/platforms/${signedIn.platformId}` })
        expect(company.json<{ name: string }>().name).toBe('Acme Tools')
        const people = await get({ account: signedIn, url: '/api/v1/users' })
        expect(people.json<{ data: { email: string }[] }>().data.map((person) => person.email)).toEqual(['ada@acme-tools.test'])
    })

    it('ends the session that was open before the move', async () => {
        const stale = await get({ account: ada, url: '/api/v1/users' })
        expect(stale.statusCode).toBeGreaterThanOrEqual(StatusCodes.UNAUTHORIZED)
        expect(stale.body).not.toContain('operator@vb.test')
    })

    it('leaves everyone else in the first company', async () => {
        const people = await get({ account: await signIn('operator@vb.test'), url: '/api/v1/users' })
        expect(people.json<{ data: unknown[] }>().data).toHaveLength(5)
    })

    it('does nothing on a second run', async () => {
        expect((await vbUserMove.plan({ query })).moves).toEqual([])
        expect(await vbUserMove.movePerson({ query, move: adaMove, operatorPlatformId: operator.platformId })).toBeNull()
    })

    it('sends jobs that were queued before the move to the new company', async () => {
        const signedIn = await signIn('ada@acme-tools.test')
        const job = { schemaVersion: 1, platformId: operator.platformId, projectId: ada.projectId, jobType: WorkerJobType.RENEW_WEBHOOK, flowId: adaFlowId, flowVersionId: apId() }
        const current = await companySpaces.withCurrentCompany({ jobData: job, log: app.log })
        expect(current).toEqual({ ...job, platformId: signedIn.platformId })
        const operatorJob = { ...job, projectId: operator.projectId }
        expect(await companySpaces.withCurrentCompany({ jobData: operatorJob, log: app.log })).toBe(operatorJob)
    })
})

const query: QueryFn = async ({ sql, params }) => databaseConnection().query(sql, params)

async function signUp(email: string): Promise<Account> {
    const res = await app.inject({ method: 'POST', url: '/api/v1/authentication/sign-up', body: { email, password: PASSWORD, firstName: 'Test', lastName: 'Person', trackEvents: false, newsLetter: false } })
    expect(res.statusCode).toBe(StatusCodes.OK)
    return res.json<Account>()
}

async function signIn(email: string): Promise<Account> {
    const res = await app.inject({ method: 'POST', url: '/api/v1/authentication/sign-in', body: { email, password: PASSWORD } })
    expect(res.statusCode).toBe(StatusCodes.OK)
    return res.json<Account>()
}

async function createFlow(account: Account): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/v1/flows', headers: { authorization: `Bearer ${account.token}` }, body: { displayName: 'Flow', projectId: account.projectId } })
    expect(res.statusCode).toBe(StatusCodes.CREATED)
    return res.json<{ id: string }>().id
}

async function saveConnection({ externalId, projectIds }: { externalId: string, projectIds: string[] }): Promise<void> {
    await databaseConnection().getRepository('app_connection').save({
        id: apId(),
        displayName: externalId,
        externalId,
        type: 'SECRET_TEXT',
        status: 'ACTIVE',
        platformId: operator.platformId,
        pieceName: '@activepieces/piece-webhook',
        pieceVersion: '0.3.1',
        projectIds,
        scope: 'PROJECT',
        value: await encryptUtils.encryptObject({ type: 'SECRET_TEXT', secret_text: 'x' }),
    })
}

async function get({ account, url }: { account: Account, url: string }) {
    return app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${account.token}` } })
}

type Account = {
    id: string
    token: string
    platformId: string
    projectId: string
    platformRole: string
}
