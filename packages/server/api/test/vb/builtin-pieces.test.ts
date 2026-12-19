import { execFileSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { apId } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import jwt from 'jsonwebtoken'
import { pieceRepos } from '../../src/app/pieces/metadata/piece-metadata-service'
import { vbBuiltinPieces } from '../../src/app/vb/pieces/builtin-pieces'
import { setupTestEnvironment } from '../helpers/test-setup'

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..')
const MANIFEST = path.join(REPO_ROOT, 'vb', 'piece-bundles', 'manifest.json')
const PACK_TIMEOUT_MS = 600_000
const SETUP_TIMEOUT_MS = 720_000
const TEST_JWT_SECRET = 'secret'
const APP_DATA = '@activepieces/piece-vb-app-data'

let app: FastifyInstance

beforeAll(async () => {
    if (!existsSync(MANIFEST)) {
        execFileSync('bun', ['scripts/vb/pack-pieces.ts'], { cwd: REPO_ROOT, stdio: 'ignore', timeout: PACK_TIMEOUT_MS })
    }
    app = await setupTestEnvironment({ fresh: true })
}, SETUP_TIMEOUT_MS)

describe('VirtuosoBuild pieces packed in the image', () => {
    it('registers every packed piece as an official piece at boot', async () => {
        const packed = vbBuiltinPieces.names()
        expect(packed).toEqual(expect.arrayContaining([APP_DATA, '@activepieces/piece-vb-commerce', '@activepieces/piece-vb-forms', '@activepieces/piece-vb-site']))
        const rows = await pieceRepos().find({ select: { name: true, version: true, platformId: true, pieceType: true }, where: packed.map((name) => ({ name })) })
        expect(rows.map((row) => row.name).sort()).toEqual([...packed].sort())
        expect(rows.every((row) => row.platformId === null && row.pieceType === 'OFFICIAL')).toBe(true)
    })

    it('registering again adds nothing', async () => {
        expect(await vbBuiltinPieces.register(app.log)).toBe(0)
    })

    it('serves the packed tarball to the engine', async () => {
        const row = await pieceRepos().findOneByOrFail({ name: APP_DATA })
        const engineToken = jwt.sign({ type: PrincipalType.ENGINE, id: apId(), projectId: apId(), platform: { id: apId() } }, TEST_JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h', keyid: '1', issuer: 'activepieces' })
        const res = await app.inject({
            method: 'GET',
            url: `/api/v1/engine/pieces/bundle?name=${encodeURIComponent(APP_DATA)}&version=${row.version}`,
            headers: { authorization: `Bearer ${engineToken}` },
        })
        expect(res.statusCode).toBe(StatusCodes.OK)
        const file = vbBuiltinPieces.bundleFile({ name: APP_DATA, version: row.version })
        expect(file).not.toBeNull()
        expect(res.rawPayload.equals(readFileSync(file ?? ''))).toBe(true)
    })

    it('leaves other pieces to the normal download', async () => {
        const engineToken = jwt.sign({ type: PrincipalType.ENGINE, id: apId(), projectId: apId(), platform: { id: apId() } }, TEST_JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h', keyid: '1', issuer: 'activepieces' })
        const res = await app.inject({
            method: 'GET',
            url: '/api/v1/engine/pieces/bundle?name=%40activepieces%2Fpiece-slack&version=0.0.1',
            headers: { authorization: `Bearer ${engineToken}` },
        })
        expect(res.statusCode).toBe(StatusCodes.TEMPORARY_REDIRECT)
    })
})
