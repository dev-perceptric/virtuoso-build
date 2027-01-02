import { existsSync, readFileSync } from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { FlowActionType, flowStructureUtil, FlowTriggerType, Step, TemplateType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { templateValidator } from '../../src/app/template/template-validator'
import { TemplateEntity } from '../../src/app/template/template.entity'
import { vbPieceAllowlist } from '../../src/app/vb/pieces/allowlist'
import { vbOfficialTemplates } from '../../src/app/vb/templates/official-templates'
import { setupTestEnvironment } from '../helpers/test-setup'

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..')
const PIECE_FOLDERS = ['community', 'core', 'custom']
const PICKED_IN_WORKSPACE = new Set(['DROPDOWN', 'MULTI_SELECT_DROPDOWN', 'DYNAMIC'])
const CONNECTION_REF = /^\{\{connections\['[a-z0-9-]+'\]\}\}$/
const SETUP_TIMEOUT_MS = 120_000

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment({ fresh: true })
}, SETUP_TIMEOUT_MS)

const templates = vbOfficialTemplates.files()

describe('VirtuosoBuild official templates', () => {
    it('ships 253 templates', () => {
        expect(templates).toHaveLength(253)
    })

    it.each(templates.map((template) => [template.slug, template]))('%s imports with no validation errors', async (_slug, template) => {
        const prepared = await templateValidator.validateAndPrepare({ flows: template.body.flows, log: app.log })
        expect(prepared.flows).toHaveLength(1)
        const steps = prepared.flows.flatMap((flow) => flowStructureUtil.getAllSteps(flow.trigger))
        const problems = steps.flatMap((step) => stepProblems(step))
        expect(problems).toEqual([])
    })

    it('lists the templates as official on the Templates page', async () => {
        const res = await app.inject({ method: 'GET', url: `/api/v1/templates?type=${TemplateType.OFFICIAL}` })
        expect(res.statusCode).toBe(StatusCodes.OK)
        const names = res.json<{ data: { name: string, type: string }[] }>().data.map((template) => template.name)
        expect(names.sort()).toEqual(templates.map((template) => template.body.name).sort())
    })

    it('seeding again keeps one row per template', async () => {
        await vbOfficialTemplates.seed(app.log)
        const res = await app.inject({ method: 'GET', url: `/api/v1/templates?type=${TemplateType.OFFICIAL}` })
        expect(res.json<{ data: unknown[] }>().data).toHaveLength(templates.length)
    })

    it('seeding removes official templates that are no longer shipped', async () => {
        const repo = databaseConnection().getRepository(TemplateEntity)
        const kept = await repo.findOneByOrFail({ id: vbOfficialTemplates.idFor(templates[0].slug) })
        const staleId = vbOfficialTemplates.idFor('99-retired-template')
        await repo.save({ ...kept, id: staleId, name: 'Retired template' })
        await vbOfficialTemplates.seed(app.log)
        expect(await repo.findOneBy({ id: staleId })).toBeNull()
        expect(await repo.countBy({ type: TemplateType.OFFICIAL })).toBe(templates.length)
    })

    it('serves the categories of the templates', async () => {
        const res = await app.inject({ method: 'GET', url: '/api/v1/templates/categories' })
        expect(res.statusCode).toBe(StatusCodes.OK)
        expect(res.json<{ value: string[] }>().value).toEqual(expect.arrayContaining(['Sales', 'Support', 'Payments', 'Operations', 'Marketing']))
    })
})

function stepProblems(step: Step): string[] {
    if (step.type !== FlowActionType.PIECE && step.type !== FlowTriggerType.PIECE) {
        return []
    }
    const { pieceName, pieceVersion, input } = step.settings
    const allowed = vbPieceAllowlist.load().get(pieceName)
    if (allowed === undefined || allowed.version !== pieceVersion) {
        return [`${step.name}: ${pieceName}@${pieceVersion} is not in the piece allowlist`]
    }
    const metadata = loadPieceMetadata(pieceName)
    const component = step.type === FlowTriggerType.PIECE ? metadata.triggers[step.settings.triggerName ?? ''] : metadata.actions[step.settings.actionName ?? '']
    if (component === undefined) {
        return [`${step.name}: ${pieceName} has no step named ${step.settings.triggerName ?? step.settings.actionName}`]
    }
    const unknownInputs = Object.keys(input).filter((key) => key !== 'auth' && !(key in component.props))
    const missing = Object.entries(component.props)
        .filter(([key, prop]) => prop.required && !(key in input) && !PICKED_IN_WORKSPACE.has(prop.type))
        .map(([key]) => key)
    const needsConnection = metadata.auth !== undefined && component.requireAuth !== false
    const connection = input['auth']
    const connectionProblem = needsConnection && (typeof connection !== 'string' || !CONNECTION_REF.test(connection))
    return [
        ...unknownInputs.map((key) => `${step.name}: unknown input ${key}`),
        ...missing.map((key) => `${step.name}: missing required input ${key}`),
        ...(connectionProblem ? [`${step.name}: needs a connection`] : []),
    ]
}

function loadPieceMetadata(pieceName: string): PieceMetadataLike {
    const short = pieceName.replace('@activepieces/piece-', '')
    const dir = PIECE_FOLDERS.map((folder) => path.join(REPO_ROOT, 'packages', 'pieces', folder, short)).find((candidate) => existsSync(path.join(candidate, 'package.json')))
    if (dir === undefined) {
        throw new Error(`${pieceName}: piece source not found`)
    }
    const entry = path.join(dir, 'dist', 'src', 'index.js')
    if (!existsSync(entry)) {
        throw new Error(`${pieceName}: build it first with npx turbo run build --filter=${pieceName}`)
    }
    const manifest: unknown = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
    expect(manifest).toMatchObject({ name: pieceName })
    const loaded: unknown = createRequire(__filename)(entry)
    const piece = Object.values(isRecord(loaded) ? loaded : {}).find(isPiece)
    if (piece === undefined) {
        throw new Error(`${pieceName}: no piece export found`)
    }
    return piece.metadata()
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

function isPiece(value: unknown): value is { metadata(): PieceMetadataLike } {
    return isRecord(value) && typeof value['metadata'] === 'function'
}

type PieceMetadataLike = {
    auth?: unknown
    actions: Record<string, ComponentLike>
    triggers: Record<string, ComponentLike>
}

type ComponentLike = {
    requireAuth?: boolean
    props: Record<string, { required: boolean, type: string }>
}
