import { createServer, Server } from 'http'
import { AddressInfo } from 'net'
import { apId } from '@activepieces/core-utils'
import { ConsumableFeatureId, ExecutionType, JobData, RunEnvironment, StreamStepProgress, WorkerJobType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { createVbInternalApi, PlanId, VbInternalApi } from '../../scripts/vb-internal-api'
import { databaseConnection } from '../../src/app/database/database-connection'
import { CreditUsageSource, TrackFeatureParams } from '../../src/app/platform/billing-provider'
import { vbConcurrency, vbConcurrencyInterceptor } from '../../src/app/vb/billing/concurrency'
import { scheduleGap } from '../../src/app/vb/billing/limits'
import { vbRetention } from '../../src/app/vb/billing/retention'
import { vbBillingProvider } from '../../src/app/vb/billing/vb-billing-provider'
import { InterceptorResult, InterceptorVerdict } from '../../src/app/workers/job-queue/job-interceptor'
import { setupTestEnvironment } from '../helpers/test-setup'

const INTERNAL_TOKEN = 'test-internal-token'
const OWNER_PERMISSIONS = ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
const SETUP_TIMEOUT_MS = 120_000
const RETENTION_TIMEOUT_MS = 60_000
const OLD_LOG_AGE_DAYS = 10
const MS_PER_DAY = 86_400_000
const FREE_RUN_LIMIT = 100
const MAX_CONCURRENT_RUNS = 5
const RETRY_DELAY_MS = 10_000
const FIVE_MINUTES = 5
const FREE_ACTIVE_FLOWS = 2
const STARTER_MIN_SCHEDULE = 15
const TEN_MINUTES = 10
const ONE_HOUR = 60
const HALF_DAY = 720
const ONE_DAY = 1440
const SCHEDULE_PIECE = '@activepieces/piece-schedule'
const WEBHOOK_PIECE = '@activepieces/piece-webhook'
const PAID_PIECE = '@activepieces/piece-hubspot'

let app: FastifyInstance
let vbServer: Server
let internalApi: VbInternalApi
let signToken: (claims: TokenClaims) => Promise<string>

beforeAll(async () => {
    const { privateKey, publicKey } = await generateKeyPair('EdDSA', { extractable: true })
    const jwk = await exportJWK(publicKey)
    internalApi = createVbInternalApi({ token: INTERNAL_TOKEN, plans: {} })
    vbServer = createServer(async (req, res) => {
        if (await internalApi.handle({ req, res })) {
            return
        }
        res.writeHead(StatusCodes.OK, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ keys: [{ ...jwk, kid: 'test', alg: 'EdDSA' }] }))
    })
    await new Promise<void>((resolve) => vbServer.listen(0, '127.0.0.1', resolve))
    const { port } = addressOf(vbServer)
    process.env.AP_VB_WEB_URL = `http://127.0.0.1:${port}`
    process.env.AP_VB_INTERNAL_TOKEN = INTERNAL_TOKEN
    process.env.AP_SSRF_ALLOW_LIST = '127.0.0.1'
    signToken = async ({ sub, wid }) => new SignJWT({ wid, wname: `${wid} name`, email: `${sub}@vb.test`, name: null, role: 'owner', per: OWNER_PERMISSIONS })
        .setProtectedHeader({ alg: 'EdDSA', kid: 'test' })
        .setSubject(sub)
        .setIssuer('vb-web')
        .setAudience('vb-automations')
        .setIssuedAt()
        .setExpirationTime('10m')
        .sign(privateKey)

    app = await setupTestEnvironment({ fresh: true })
    const signUp = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email: 'admin@vb.test', password: 'Password1234!', firstName: 'Ada', lastName: 'Admin', trackEvents: false, newsLetter: false },
    })
    expect(signUp.statusCode).toBe(StatusCodes.OK)
}, SETUP_TIMEOUT_MS)

afterAll(async () => {
    await new Promise<void>((resolve) => vbServer.close(() => resolve()))
})

describe('VirtuosoBuild plan limits', () => {
    it('refuses the third active flow on Free', async () => {
        const workspace = await createWorkspace({ wid: 'ws_flows', plan: 'free' })
        await createFlow({ workspace, trigger: webhookTrigger(), enabled: true })
        await createFlow({ workspace, trigger: webhookTrigger(), enabled: true })
        const third = await createFlow({ workspace, trigger: webhookTrigger(), enabled: false })
        const res = await enable({ workspace, flowId: third })
        expect(res.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(JSON.parse(res.body).params).toMatchObject({ limitCode: 'automation_flow_limit', requiredPlan: 'starter', limit: FREE_ACTIVE_FLOWS })
    })

    it('refuses a 5-minute schedule on Starter', async () => {
        const workspace = await createWorkspace({ wid: 'ws_schedule', plan: 'starter' })
        const flowId = await createFlow({ workspace, trigger: scheduleTrigger(FIVE_MINUTES), enabled: false })
        const res = await enable({ workspace, flowId })
        expect(res.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(JSON.parse(res.body).params).toMatchObject({ limitCode: 'automation_schedule_limit', requiredPlan: 'pro', limit: STARTER_MIN_SCHEDULE })
    })

    it('refuses a paid piece on Free', async () => {
        const workspace = await createWorkspace({ wid: 'ws_piece', plan: 'free' })
        const flowId = await createFlow({ workspace, trigger: webhookTrigger(paidAction()), enabled: false })
        const res = await enable({ workspace, flowId })
        expect(res.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(JSON.parse(res.body).params).toMatchObject({ limitCode: 'automation_piece_locked', requiredPlan: 'starter' })
    })

    it('reads the smallest gap of a schedule', () => {
        expect(scheduleGap.minutesOf({ triggerName: 'every_x_minutes', input: { minutes: FIVE_MINUTES } })).toBe(FIVE_MINUTES)
        expect(scheduleGap.cronMinGapMinutes('*/10 * * * *')).toBe(TEN_MINUTES)
        expect(scheduleGap.cronMinGapMinutes('0,50 * * * *')).toBe(TEN_MINUTES)
        expect(scheduleGap.cronMinGapMinutes('0 9-17 * * 1-5')).toBe(ONE_HOUR)
        expect(scheduleGap.cronMinGapMinutes('0 9,21 * * *')).toBe(HALF_DAY)
        expect(scheduleGap.cronMinGapMinutes('30 9 * * *')).toBe(ONE_DAY)
        expect(scheduleGap.cronMinGapMinutes('not a cron')).toBeNull()
    })

    it('answers 402 to a webhook past the run limit and makes no run', async () => {
        const workspace = await createWorkspace({ wid: 'ws_runs', plan: 'free' })
        const flowId = await createFlow({ workspace, trigger: webhookTrigger(), enabled: true })
        internalApi.setRunsUsed({ workspaceId: workspace.wid, used: FREE_RUN_LIMIT })
        const res = await app.inject({ method: 'POST', url: `/api/v1/webhooks/${flowId}`, body: { hello: 'world' } })
        expect(res.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        const runs = await databaseConnection().getRepository('flow_run').countBy({ flowId })
        expect(runs).toBe(0)
        expect(internalApi.runsUsed(workspace.wid)).toBe(FREE_RUN_LIMIT)
    })

    it('makes the sixth concurrent run wait', async () => {
        const workspace = await createWorkspace({ wid: 'ws_busy', plan: 'pro' })
        const jobIds = Array.from({ length: MAX_CONCURRENT_RUNS + 1 }, () => apId())
        const verdicts = await jobIds.reduce<Promise<InterceptorResult[]>>(async (previous, jobId) => {
            const done = await previous
            const verdict = await vbConcurrency.admit({ jobId, jobData: runJob({ workspace, jobId }), log: app.log })
            return [...done, verdict]
        }, Promise.resolve([]))
        expect(verdicts.slice(0, MAX_CONCURRENT_RUNS).every((verdict) => verdict.verdict === InterceptorVerdict.ALLOW)).toBe(true)
        expect(verdicts[MAX_CONCURRENT_RUNS]).toEqual({ verdict: InterceptorVerdict.REJECT, delayInMs: RETRY_DELAY_MS })

        await vbConcurrencyInterceptor.onJobFinished({ jobId: jobIds[0], jobData: runJob({ workspace, jobId: jobIds[0] }), failed: false, log: app.log })
        const retried = await vbConcurrency.admit({ jobId: jobIds[MAX_CONCURRENT_RUNS], jobData: runJob({ workspace, jobId: jobIds[MAX_CONCURRENT_RUNS] }), log: app.log })
        expect(retried.verdict).toBe(InterceptorVerdict.ALLOW)
        expect(await vbConcurrency.tryTake({ projectId: workspace.projectId, jobId: jobIds[1], maxRuns: MAX_CONCURRENT_RUNS })).toBe(true)
    })

    it('purges a 10-day-old run log on Free and keeps it on Pro', async () => {
        const free = await createWorkspace({ wid: 'ws_keep_free', plan: 'free' })
        const pro = await createWorkspace({ wid: 'ws_keep_pro', plan: 'pro' })
        const freeLog = await createOldRunLog({ workspace: free })
        const proLog = await createOldRunLog({ workspace: pro })

        await vbRetention(app.log).run()

        const files = databaseConnection().getRepository('file')
        expect(await files.countBy({ id: freeLog.fileId })).toBe(0)
        expect(await files.countBy({ id: proLog.fileId })).toBe(1)
        const runs = databaseConnection().getRepository('flow_run')
        expect(await runs.findOneBy({ id: freeLog.runId })).toMatchObject({ logsFileId: null })
        expect(await runs.findOneBy({ id: proLog.runId })).toMatchObject({ logsFileId: proLog.fileId })
    }, RETENTION_TIMEOUT_MS)

    it('counts a run once when it is tracked twice', async () => {
        const workspace = await createWorkspace({ wid: 'ws_track', plan: 'free' })
        const runId = apId()
        const params: TrackFeatureParams = {
            featureId: ConsumableFeatureId.AP_CREDITS,
            platformId: workspace.platformId,
            value: 1,
            source: CreditUsageSource.FLOW_RUN,
            idempotencyKey: `${runId}:run`,
            properties: { platformId: workspace.platformId, projectId: workspace.projectId, flowId: apId(), flowRunId: runId, environment: RunEnvironment.PRODUCTION },
        }
        await vbBillingProvider(app.log).trackFeature(params)
        await vbBillingProvider(app.log).trackFeature(params)
        expect(internalApi.runsUsed(workspace.wid)).toBe(1)
    })
})

async function createWorkspace({ wid, plan }: { wid: string, plan: PlanId }): Promise<Workspace> {
    internalApi.setPlan({ workspaceId: wid, plan })
    const token = await signToken({ sub: `usr_${wid}`, wid })
    const res = await app.inject({ method: 'GET', url: '/api/v1/projects', headers: { authorization: `Bearer ${token}` } })
    expect(res.statusCode).toBe(StatusCodes.OK)
    const project = JSON.parse(res.body).data[0]
    return { wid, token, projectId: project.id, platformId: project.platformId }
}

async function createFlow({ workspace, trigger, enabled }: { workspace: Workspace, trigger: Record<string, unknown>, enabled: boolean }): Promise<string> {
    const res = await app.inject({
        method: 'POST',
        url: '/api/v1/flows',
        headers: { authorization: `Bearer ${workspace.token}` },
        body: { displayName: 'Limit flow', projectId: workspace.projectId },
    })
    expect(res.statusCode).toBe(StatusCodes.CREATED)
    const flow = JSON.parse(res.body)
    await databaseConnection().getRepository('flow_version').update({ id: flow.version.id }, { trigger, state: 'LOCKED', valid: true })
    await databaseConnection().getRepository('flow').update({ id: flow.id }, { publishedVersionId: flow.version.id, status: enabled ? 'ENABLED' : 'DISABLED' })
    return flow.id
}

async function enable({ workspace, flowId }: { workspace: Workspace, flowId: string }): Promise<{ statusCode: number, body: string }> {
    const res = await app.inject({
        method: 'POST',
        url: `/api/v1/flows/${flowId}`,
        headers: { authorization: `Bearer ${workspace.token}` },
        body: { type: 'CHANGE_STATUS', request: { status: 'ENABLED' } },
    })
    return { statusCode: res.statusCode, body: res.body }
}

async function createOldRunLog({ workspace }: { workspace: Workspace }): Promise<{ fileId: string, runId: string }> {
    const flowId = await createFlow({ workspace, trigger: webhookTrigger(), enabled: false })
    const flow = await databaseConnection().getRepository('flow').findOneByOrFail({ id: flowId })
    const created = new Date(Date.now() - OLD_LOG_AGE_DAYS * MS_PER_DAY).toISOString()
    const fileId = apId()
    await databaseConnection().getRepository('file').save({
        id: fileId,
        created,
        updated: created,
        projectId: workspace.projectId,
        platformId: workspace.platformId,
        data: Buffer.from('{}'),
        location: 'DB',
        type: 'FLOW_RUN_LOG',
        compression: 'NONE',
    })
    const runId = apId()
    await databaseConnection().getRepository('flow_run').save({
        id: runId,
        projectId: workspace.projectId,
        flowId,
        flowVersionId: flow.publishedVersionId,
        environment: 'PRODUCTION',
        status: 'SUCCEEDED',
        logsFileId: fileId,
        startTime: created,
        finishTime: created,
    })
    return { fileId, runId }
}

function runJob({ workspace, jobId }: { workspace: Workspace, jobId: string }): JobData {
    return {
        projectId: workspace.projectId,
        platformId: workspace.platformId,
        jobType: WorkerJobType.EXECUTE_FLOW,
        environment: RunEnvironment.PRODUCTION,
        schemaVersion: 1,
        flowId: apId(),
        flowVersionId: apId(),
        runId: jobId,
        payload: { type: 'inline', value: {} },
        streamStepProgress: StreamStepProgress.NONE,
        logsFileId: apId(),
        executionType: ExecutionType.BEGIN,
    }
}

function webhookTrigger(nextAction?: Record<string, unknown>): Record<string, unknown> {
    return {
        name: 'trigger',
        type: 'PIECE_TRIGGER',
        valid: true,
        displayName: 'Catch webhook',
        lastUpdatedDate: new Date().toISOString(),
        settings: { pieceName: WEBHOOK_PIECE, pieceVersion: '0.1.0', triggerName: 'catch_webhook', input: { authType: 'none' }, propertySettings: {} },
        ...(nextAction === undefined ? {} : { nextAction }),
    }
}

function scheduleTrigger(minutes: number): Record<string, unknown> {
    return {
        name: 'trigger',
        type: 'PIECE_TRIGGER',
        valid: true,
        displayName: 'Every few minutes',
        lastUpdatedDate: new Date().toISOString(),
        settings: { pieceName: SCHEDULE_PIECE, pieceVersion: '0.1.0', triggerName: 'every_x_minutes', input: { minutes }, propertySettings: {} },
    }
}

function paidAction(): Record<string, unknown> {
    return {
        name: 'step_1',
        type: 'PIECE',
        valid: true,
        displayName: 'Create contact',
        lastUpdatedDate: new Date().toISOString(),
        settings: { pieceName: PAID_PIECE, pieceVersion: '0.1.0', actionName: 'create_contact', input: {}, propertySettings: {} },
    }
}

function addressOf(server: Server): AddressInfo {
    const address = server.address()
    if (address === null || typeof address === 'string') {
        throw new Error('server has no port')
    }
    return address
}

type TokenClaims = {
    sub: string
    wid: string
}

type Workspace = {
    wid: string
    token: string
    projectId: string
    platformId: string
}
