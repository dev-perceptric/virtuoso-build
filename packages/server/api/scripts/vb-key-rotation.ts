import * as crypto from 'node:crypto'

export const vbKeyRotation = {
    decrypt,
    encrypt,
    async rotate({ query, oldKey, newKey, dryRun }: RotateParams): Promise<RotationReport> {
        assertKey(oldKey)
        assertKey(newKey)
        const targets = await Promise.all(ROTATION_TARGETS.map(async (target) => {
            const rows = await query({ sql: `SELECT "id", "${target.column}" AS "payload" FROM "${target.table}" WHERE "${target.column}" IS NOT NULL${target.where ?? ''}`, params: [] })
            const updates = rows.map((row) => ({ id: String(row.id), payload: target.shape === 'single' ? rotateSingle({ payload: row.payload, oldKey, newKey }) : rotateHeaders({ payload: row.payload, oldKey, newKey }) }))
            return { target, updates }
        }))
        if (!dryRun) {
            await targets.reduce(async (previous, { target, updates }) => {
                await previous
                await updates.reduce(async (prior, update) => {
                    await prior
                    await query({ sql: `UPDATE "${target.table}" SET "${target.column}" = $1 WHERE "id" = $2`, params: [JSON.stringify(update.payload), update.id] })
                }, Promise.resolve())
            }, Promise.resolve())
        }
        return Object.fromEntries(targets.map(({ target, updates }) => [`${target.table}.${target.column}`, updates.length]))
    },
}

function rotateSingle({ payload, oldKey, newKey }: PayloadKeys): EncryptedObject {
    const parsed = readEncrypted(payload)
    return encrypt({ plain: decrypt({ encrypted: parsed, key: oldKey }), key: newKey })
}

function rotateHeaders({ payload, oldKey, newKey }: PayloadKeys): Record<string, unknown> {
    const headers = readRecord(payload)
    const values = readRecord(headers.values ?? {})
    const rotated = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, rotateSingle({ payload: value, oldKey, newKey })]))
    return { ...headers, values: rotated }
}

function decrypt({ encrypted, key }: { encrypted: EncryptedObject, key: string }): string {
    const decipher = crypto.createDecipheriv(ALGORITHM, Buffer.from(key, 'binary'), Buffer.from(encrypted.iv, 'hex'))
    return decipher.update(encrypted.data, 'hex', 'utf8') + decipher.final('utf8')
}

function encrypt({ plain, key }: { plain: string, key: string }): EncryptedObject {
    const iv = crypto.randomBytes(IV_LENGTH)
    const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(key, 'binary'), iv)
    return { iv: iv.toString('hex'), data: cipher.update(plain, 'utf8', 'hex') + cipher.final('hex') }
}

function readEncrypted(payload: unknown): EncryptedObject {
    const value = readRecord(payload)
    if (typeof value.iv !== 'string' || typeof value.data !== 'string') {
        throw new Error('stored value is not an encrypted object')
    }
    return { iv: value.iv, data: value.data }
}

function readRecord(payload: unknown): Record<string, unknown> {
    const value: unknown = typeof payload === 'string' ? JSON.parse(payload) : payload
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error('stored value is not an object')
    }
    return Object.fromEntries(Object.entries(value))
}

function assertKey(key: string): void {
    if (Buffer.from(key, 'binary').length !== KEY_BYTES) {
        throw new Error(`encryption keys must be ${KEY_BYTES} characters`)
    }
}

const ALGORITHM = 'aes-256-cbc'
const IV_LENGTH = 16
const KEY_BYTES = 32

export const ROTATION_TARGETS: readonly RotationTarget[] = [
    { table: 'app_connection', column: 'value', shape: 'single' },
    { table: 'ai_provider', column: 'auth', shape: 'single' },
    { table: 'ai_tool_config', column: 'auth', shape: 'single' },
    { table: 'variable', column: 'value', shape: 'single' },
    { table: 'flag', column: 'value', shape: 'single', where: ' AND "id" = \'OIDC_RSA_PRIVATE_KEY\'' },
    { table: 'event_destination', column: 'headers', shape: 'headers' },
]

export type EncryptedObject = { iv: string, data: string }
export type QueryFn = (params: { sql: string, params: unknown[] }) => Promise<Record<string, unknown>[]>
export type RotationReport = Record<string, number>
type RotationTarget = { table: string, column: string, shape: 'single' | 'headers', where?: string }
type RotateParams = { query: QueryFn, oldKey: string, newKey: string, dryRun: boolean }
type PayloadKeys = { payload: unknown, oldKey: string, newKey: string }
