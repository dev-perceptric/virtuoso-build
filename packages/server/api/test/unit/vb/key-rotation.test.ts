import { PGlite } from '@electric-sql/pglite'
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { QueryFn, ROTATION_TARGETS, vbKeyRotation } from '../../../scripts/vb-key-rotation'
import { commonProperties } from '../../../src/app/database/database-connection'
import { betterAuthSecret } from '../../../src/app/vb/auth/better-auth/better-auth-secret'

const OLD_KEY = '0123456789abcdef0123456789abcdef'
const NEW_KEY = 'fedcba9876543210fedcba9876543210'
const SECRET_COLUMNS = ['tokens', 'secrets', 'token', 'clientSecret', 'eventsKey', 'waitingEventsKey']
const WRONG_KEY = 'ffffffffffffffffffffffffffffffff'
const db = new PGlite()
const query: QueryFn = async ({ sql, params }) => (await db.query<Record<string, unknown>>(sql, params)).rows

describe('encryption key rotation', () => {
    beforeAll(async () => {
        await db.exec(ROTATION_TARGETS.filter((target) => target.shape !== 'better-auth').map((target) => `CREATE TABLE IF NOT EXISTS "${target.table}" ("id" text PRIMARY KEY); ALTER TABLE "${target.table}" ADD COLUMN "${target.column}" jsonb;`).join('\n'))
        await db.exec('CREATE TABLE "vb_auth_two_factor" ("id" text PRIMARY KEY, "secret" text, "backupCodes" text)')
        const key = betterAuthSecret.derive(OLD_KEY)
        await query({ sql: 'INSERT INTO "vb_auth_two_factor" VALUES ($1, $2, $3)', params: ['t1', await symmetricEncrypt({ key, data: 'totp-secret' }), await symmetricEncrypt({ key, data: '["code-1"]' })] })
        await insert({ table: 'app_connection', column: 'value', id: 'c1', payload: sealed({ secret_text: 'conn-secret' }) })
        await insert({ table: 'variable', column: 'value', id: 'v1', payload: sealed({ secret_text: 'var-secret' }) })
        await insert({ table: 'ai_provider', column: 'auth', id: 'a1', payload: sealed({ apiKey: 'sk-test' }) })
        await insert({ table: 'flag', column: 'value', id: 'OIDC_RSA_PRIVATE_KEY', payload: vbKeyRotation.encrypt({ plain: 'pem-body', key: OLD_KEY }) })
        await insert({ table: 'flag', column: 'value', id: 'OTHER_FLAG', payload: { plain: true } })
        await insert({ table: 'event_destination', column: 'headers', id: 'e1', payload: { values: { Authorization: vbKeyRotation.encrypt({ plain: 'Bearer x', key: OLD_KEY }) } } })
    })

    afterAll(async () => {
        await db.close()
    })

    it('a wrong old key fails before any write', async () => {
        await expect(vbKeyRotation.rotate({ query, oldKey: WRONG_KEY, newKey: NEW_KEY, dryRun: false })).rejects.toThrow()
        expect(await openWith({ table: 'app_connection', column: 'value', id: 'c1', key: OLD_KEY })).toContain('conn-secret')
    })

    it('a dry run counts rows and changes nothing', async () => {
        const report = await vbKeyRotation.rotate({ query, oldKey: OLD_KEY, newKey: NEW_KEY, dryRun: true })
        expect(report['app_connection.value']).toBe(1)
        expect(report['flag.value']).toBe(1)
        expect(await openWith({ table: 'variable', column: 'value', id: 'v1', key: OLD_KEY })).toContain('var-secret')
    })

    it('re-encrypts every column with the new key', async () => {
        await vbKeyRotation.rotate({ query, oldKey: OLD_KEY, newKey: NEW_KEY, dryRun: false })
        expect(await openWith({ table: 'app_connection', column: 'value', id: 'c1', key: NEW_KEY })).toContain('conn-secret')
        expect(await openWith({ table: 'variable', column: 'value', id: 'v1', key: NEW_KEY })).toContain('var-secret')
        expect(await openWith({ table: 'ai_provider', column: 'auth', id: 'a1', key: NEW_KEY })).toContain('sk-test')
        expect(await openWith({ table: 'flag', column: 'value', id: 'OIDC_RSA_PRIVATE_KEY', key: NEW_KEY })).toBe('pem-body')
        const [twoStep] = await query({ sql: 'SELECT * FROM "vb_auth_two_factor"', params: [] })
        expect(await symmetricDecrypt({ key: betterAuthSecret.derive(NEW_KEY), data: String(twoStep.secret) })).toBe('totp-secret')
        expect(await symmetricDecrypt({ key: betterAuthSecret.derive(NEW_KEY), data: String(twoStep.backupCodes) })).toBe('["code-1"]')
        const headers = (await query({ sql: 'SELECT "headers" FROM "event_destination" WHERE "id" = $1', params: ['e1'] }))[0].headers
        expect(JSON.stringify(headers)).not.toContain('Bearer')
        expect(vbKeyRotation.decrypt({ encrypted: readHeader(headers), key: NEW_KEY })).toBe('Bearer x')
        expect((await query({ sql: 'SELECT "value" FROM "flag" WHERE "id" = $1', params: ['OTHER_FLAG'] }))[0].value).toEqual({ plain: true })
    })

    it('covers every secret of our own features', async () => {
        const encrypted = commonProperties.entities.flatMap((entity) => Object.keys(entity.options.columns)
            .filter((column) => SECRET_COLUMNS.includes(column) && entity.options.columns[column]?.type === 'jsonb')
            .map((column) => `${entity.options.name}.${column}`))
        const covered = ROTATION_TARGETS.map((target) => `${target.table}.${target.column}`)
        expect(encrypted.length).toBeGreaterThan(8)
        expect(encrypted.filter((column) => !covered.includes(column))).toEqual([])
    })
})

function sealed(value: Record<string, string>): { iv: string, data: string } {
    return vbKeyRotation.encrypt({ plain: JSON.stringify(value), key: OLD_KEY })
}

async function insert({ table, column, id, payload }: { table: string, column: string, id: string, payload: unknown }): Promise<void> {
    await query({ sql: `INSERT INTO "${table}" ("id", "${column}") VALUES ($1, $2)`, params: [id, JSON.stringify(payload)] })
}

async function openWith({ table, column, id, key }: { table: string, column: string, id: string, key: string }): Promise<string> {
    const rows = await query({ sql: `SELECT "${column}" AS "payload" FROM "${table}" WHERE "id" = $1`, params: [id] })
    const payload = rows[0].payload
    if (typeof payload !== 'object' || payload === null || !('iv' in payload) || !('data' in payload) || typeof payload.iv !== 'string' || typeof payload.data !== 'string') {
        throw new Error('not encrypted')
    }
    return vbKeyRotation.decrypt({ encrypted: { iv: payload.iv, data: payload.data }, key })
}

function readHeader(headers: unknown): { iv: string, data: string } {
    if (typeof headers !== 'object' || headers === null || !('values' in headers)) {
        throw new Error('no header values')
    }
    const values: unknown = headers.values
    if (typeof values !== 'object' || values === null || !('Authorization' in values)) {
        throw new Error('no authorization header')
    }
    const entry: unknown = values.Authorization
    if (typeof entry !== 'object' || entry === null || !('iv' in entry) || !('data' in entry) || typeof entry.iv !== 'string' || typeof entry.data !== 'string') {
        throw new Error('header is not encrypted')
    }
    return { iv: entry.iv, data: entry.data }
}
