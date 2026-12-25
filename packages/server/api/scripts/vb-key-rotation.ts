import * as crypto from 'node:crypto'
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto'
import { betterAuthSecret } from '../src/app/vb/auth/better-auth/better-auth-secret'

export const vbKeyRotation = {
    decrypt,
    encrypt,
    async rotate({ query, oldKey, newKey, dryRun }: RotateParams): Promise<RotationReport> {
        assertKey(oldKey)
        assertKey(newKey)
        const targets = await Promise.all(ROTATION_TARGETS.map(async (target) => {
            const rows = await query({ sql: `SELECT "id", "${target.column}" AS "payload" FROM "${target.table}" WHERE "${target.column}" IS NOT NULL${target.where ?? ''}`, params: [] })
            const updates = await Promise.all(rows.map(async (row) => ({ id: String(row.id), value: await rotateValue({ shape: target.shape, payload: row.payload, oldKey, newKey }) })))
            return { target, updates }
        }))
        if (!dryRun) {
            await targets.reduce(async (previous, { target, updates }) => {
                await previous
                await updates.reduce(async (prior, update) => {
                    await prior
                    await query({ sql: `UPDATE "${target.table}" SET "${target.column}" = $1 WHERE "id" = $2`, params: [update.value, update.id] })
                }, Promise.resolve())
            }, Promise.resolve())
        }
        return Object.fromEntries(targets.map(({ target, updates }) => [`${target.table}.${target.column}`, updates.length]))
    },
}

async function rotateValue({ shape, ...keys }: PayloadKeys & { shape: RotationTarget['shape'] }): Promise<string> {
    switch (shape) {
        case 'single':
            return JSON.stringify(rotateSingle(keys))
        case 'headers':
            return JSON.stringify(rotateHeaders(keys))
        case 'better-auth':
            return rotateBetterAuth(keys)
    }
}

async function rotateBetterAuth({ payload, oldKey, newKey }: PayloadKeys): Promise<string> {
    const plain = await symmetricDecrypt({ key: betterAuthSecret.derive(oldKey), data: String(payload) })
    return symmetricEncrypt({ key: betterAuthSecret.derive(newKey), data: plain })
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
    { table: 'vb_chat_mcp_server', column: 'token', shape: 'single' },
    { table: 'vb_app_login', column: 'clientSecret', shape: 'single' },
    { table: 'vb_app_login', column: 'eventsKey', shape: 'single' },
    { table: 'vb_app_login', column: 'waitingEventsKey', shape: 'single' },
    { table: 'vb_notion_login', column: 'tokens', shape: 'single' },
    { table: 'vb_slack_workspace', column: 'tokens', shape: 'single' },
    { table: 'vb_slack_person', column: 'tokens', shape: 'single' },
    { table: 'vb_library_login', column: 'tokens', shape: 'single' },
    { table: 'vb_github_app', column: 'secrets', shape: 'single' },
    { table: 'vb_billing_setup', column: 'secrets', shape: 'single' },
    { table: 'vb_auth_two_factor', column: 'secret', shape: 'better-auth' },
    { table: 'vb_auth_two_factor', column: 'backupCodes', shape: 'better-auth' },
]

export type EncryptedObject = { iv: string, data: string }
export type QueryFn = (params: { sql: string, params: unknown[] }) => Promise<Record<string, unknown>[]>
export type RotationReport = Record<string, number>
type RotationTarget = { table: string, column: string, shape: 'single' | 'headers' | 'better-auth', where?: string }
type RotateParams = { query: QueryFn, oldKey: string, newKey: string, dryRun: boolean }
type PayloadKeys = { payload: unknown, oldKey: string, newKey: string }
