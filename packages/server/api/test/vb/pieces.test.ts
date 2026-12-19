import { createServer, Server } from 'http'
import { AddressInfo } from 'net'
import { PackageType, PieceType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { compare } from '../../../../../scripts/vb/check-pieces'
import { createVbInternalApi, PlanId, VbInternalApi } from '../../scripts/vb-internal-api'
import { databaseConnection } from '../../src/app/database/database-connection'
import { pieceMetadataService } from '../../src/app/pieces/metadata/piece-metadata-service'
import { vbPieceAllowlist } from '../../src/app/vb/pieces/allowlist'
import { setupTestEnvironment } from '../helpers/test-setup'

const INTERNAL_TOKEN = 'test-internal-token'
const OWNER_PERMISSIONS = ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
const SETUP_TIMEOUT_MS = 120_000
const FREE_PIECE = '@activepieces/piece-gmail'
const PAID_PIECE = '@activepieces/piece-hubspot'
const UNLISTED_PIECE = '@activepieces/piece-openai'
const WEBHOOK_PIECE = '@activepieces/piece-webhook'
const VB_ONLY_PIECE = '@activepieces/piece-vb-app-data'

let app: FastifyInstance
let vbServer: Server
let internalApi: VbInternalApi
let signToken: (claims: { sub: string, wid: string }) => Promise<string>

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
    await Promise.all([FREE_PIECE, PAID_PIECE, UNLISTED_PIECE].map((name) => seedPiece(name)))
}, SETUP_TIMEOUT_MS)

afterAll(async () => {
    await new Promise<void>((resolve) => vbServer.close(() => resolve()))
})

describe('VirtuosoBuild piece allowlist', () => {
    it('loads the pinned list with tiers', () => {
        expect(vbPieceAllowlist.tierOf(FREE_PIECE)).toBe('free')
        expect(vbPieceAllowlist.tierOf(PAID_PIECE)).toBe('paid')
        expect(vbPieceAllowlist.tierOf(UNLISTED_PIECE)).toBeNull()
    })

    it('shows every piece but the VirtuosoBuild-only ones when the VirtuosoBuild app is not connected', () => {
        const connectedUrl = process.env.AP_VB_WEB_URL
        expect(vbPieceAllowlist.isUsable({ pieceName: VB_ONLY_PIECE, planTier: null })).toBe(true)
        process.env.AP_VB_WEB_URL = ''
        expect(vbPieceAllowlist.isUsable({ pieceName: VB_ONLY_PIECE, planTier: null })).toBe(false)
        expect(vbPieceAllowlist.isUsable({ pieceName: '@activepieces/piece-vb-ai', planTier: null })).toBe(true)
        expect(vbPieceAllowlist.isUsable({ pieceName: FREE_PIECE, planTier: null })).toBe(true)
        expect(vbPieceAllowlist.isUsable({ pieceName: UNLISTED_PIECE, planTier: null })).toBe(true)
        process.env.AP_VB_WEB_URL = connectedUrl
    })

    it('shows a Free workspace only free pieces, even when hidden pieces are asked for', async () => {
        const workspace = await createWorkspace({ wid: 'ws_list_free', plan: 'free' })
        const names = await listPieceNames({ workspace, includeHidden: false })
        expect(names).toContain(FREE_PIECE)
        expect(names).not.toContain(PAID_PIECE)
        expect(names).not.toContain(UNLISTED_PIECE)
        const withHidden = await listPieceNames({ workspace, includeHidden: true })
        expect(withHidden).not.toContain(PAID_PIECE)
        expect(withHidden).not.toContain(UNLISTED_PIECE)
    })

    it('shows a paid workspace free and paid pieces but never unlisted ones', async () => {
        const workspace = await createWorkspace({ wid: 'ws_list_pro', plan: 'pro' })
        const names = await listPieceNames({ workspace, includeHidden: false })
        expect(names).toEqual(expect.arrayContaining([FREE_PIECE, PAID_PIECE]))
        expect(names).not.toContain(UNLISTED_PIECE)
        const unlisted = await app.inject({
            method: 'GET',
            url: `/api/v1/pieces/${encodeURIComponent(UNLISTED_PIECE)}?projectId=${workspace.projectId}`,
            headers: { authorization: `Bearer ${workspace.token}` },
        })
        expect(unlisted.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('refuses to run a step from a piece that is not on the list', async () => {
        const workspace = await createWorkspace({ wid: 'ws_run_unlisted', plan: 'pro' })
        const flowVersionId = await createFlowVersion({ workspace, actionPiece: UNLISTED_PIECE })
        const res = await testStep({ workspace, flowVersionId })
        expect(res.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(JSON.parse(res.body).params).toMatchObject({ limitCode: 'automation_piece_locked', requiredPlan: null })
    })

    it('refuses to run a paid piece step on Free', async () => {
        const workspace = await createWorkspace({ wid: 'ws_run_paid', plan: 'free' })
        const flowVersionId = await createFlowVersion({ workspace, actionPiece: PAID_PIECE })
        const res = await testStep({ workspace, flowVersionId })
        expect(res.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(JSON.parse(res.body).params).toMatchObject({ limitCode: 'automation_piece_locked', requiredPlan: 'starter' })
    })

    it('fails the CI check when a pinned version is not the one in the repo', () => {
        const packages = new Map([[FREE_PIECE, { name: FREE_PIECE, version: '0.19.11', license: undefined, dir: '/repo/packages/pieces/community/gmail', entry: '/x.js' }]])
        expect(compare({ rows: [{ name: FREE_PIECE, version: '0.19.11', tier: 'free' }], packages })).toEqual([])
        expect(compare({ rows: [{ name: FREE_PIECE, version: '0.19.10', tier: 'free' }], packages })).toEqual([`${FREE_PIECE}: list pins 0.19.10 but the repo has 0.19.11`])
        expect(compare({ rows: [{ name: UNLISTED_PIECE, version: '1.0.0', tier: 'free' }], packages })).toEqual([`${UNLISTED_PIECE}: not found in packages/pieces`])
    })
})

async function seedPiece(name: string): Promise<void> {
    await pieceMetadataService(app.log).create({
        pieceMetadata: {
            name,
            displayName: name.replace('@activepieces/piece-', ''),
            logoUrl: 'https://cdn.example.com/logo.png',
            description: 'Seeded for the allowlist test',
            authors: [],
            version: '1.0.0',
            minimumSupportedRelease: '0.0.0',
            maximumSupportedRelease: '99999.0.0',
            actions: {},
            triggers: {},
            i18n: undefined,
            contextInfo: undefined,
        },
        packageType: PackageType.REGISTRY,
        pieceType: PieceType.OFFICIAL,
    })
}

async function createWorkspace({ wid, plan }: { wid: string, plan: PlanId }): Promise<Workspace> {
    internalApi.setPlan({ workspaceId: wid, plan })
    const token = await signToken({ sub: `usr_${wid}`, wid })
    const res = await app.inject({ method: 'GET', url: '/api/v1/projects', headers: { authorization: `Bearer ${token}` } })
    expect(res.statusCode).toBe(StatusCodes.OK)
    return { token, projectId: JSON.parse(res.body).data[0].id }
}

async function listPieceNames({ workspace, includeHidden }: { workspace: Workspace, includeHidden: boolean }): Promise<string[]> {
    const res = await app.inject({
        method: 'GET',
        url: `/api/v1/pieces?projectId=${workspace.projectId}&includeHidden=${includeHidden}`,
        headers: { authorization: `Bearer ${workspace.token}` },
    })
    expect(res.statusCode).toBe(StatusCodes.OK)
    const pieces: { name: string }[] = JSON.parse(res.body)
    return pieces.map((piece) => piece.name)
}

async function createFlowVersion({ workspace, actionPiece }: { workspace: Workspace, actionPiece: string }): Promise<string> {
    const res = await app.inject({
        method: 'POST',
        url: '/api/v1/flows',
        headers: { authorization: `Bearer ${workspace.token}` },
        body: { displayName: 'Allowlist flow', projectId: workspace.projectId },
    })
    expect(res.statusCode).toBe(StatusCodes.CREATED)
    const flow = JSON.parse(res.body)
    const now = new Date().toISOString()
    await databaseConnection().getRepository('flow_version').update({ id: flow.version.id }, {
        trigger: {
            name: 'trigger',
            type: 'PIECE_TRIGGER',
            valid: true,
            displayName: 'Catch webhook',
            lastUpdatedDate: now,
            settings: { pieceName: WEBHOOK_PIECE, pieceVersion: '0.3.1', triggerName: 'catch_webhook', input: {}, propertySettings: {} },
            nextAction: {
                name: 'step_1',
                type: 'PIECE',
                valid: true,
                displayName: 'Step',
                lastUpdatedDate: now,
                settings: { pieceName: actionPiece, pieceVersion: '1.0.0', actionName: 'do_it', input: {}, propertySettings: {} },
            },
        },
    })
    return flow.version.id
}

async function testStep({ workspace, flowVersionId }: { workspace: Workspace, flowVersionId: string }): Promise<{ statusCode: number, body: string }> {
    const res = await app.inject({
        method: 'POST',
        url: '/api/v1/sample-data/test-step',
        headers: { authorization: `Bearer ${workspace.token}` },
        body: { projectId: workspace.projectId, flowVersionId, stepName: 'step_1' },
    })
    return { statusCode: res.statusCode, body: res.body }
}

function addressOf(server: Server): AddressInfo {
    const address = server.address()
    if (address === null || typeof address === 'string') {
        throw new Error('server has no port')
    }
    return address
}

type Workspace = {
    token: string
    projectId: string
}
