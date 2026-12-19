import { DataSource } from 'typeorm'
import { vbKeyRotation } from './vb-key-rotation'

async function main(): Promise<void> {
    const url = requireEnv('AP_POSTGRES_URL')
    const oldKey = requireEnv('VB_ROTATE_OLD_KEY')
    const newKey = requireEnv('VB_ROTATE_NEW_KEY')
    const dryRun = process.env.VB_ROTATE_DRY_RUN !== 'false'
    const dataSource = new DataSource({ type: 'postgres', url, synchronize: false, entities: [] })
    await dataSource.initialize()
    const result = await dataSource.transaction(async (manager) => {
        const query = async ({ sql, params }: { sql: string, params: unknown[] }): Promise<Record<string, unknown>[]> => {
            const rows: unknown = await manager.query(sql, params)
            return Array.isArray(rows) ? rows.filter(isRow) : []
        }
        return vbKeyRotation.rotate({ query, oldKey, newKey, dryRun })
    }).finally(() => dataSource.destroy())
    process.stdout.write(`${JSON.stringify({ dryRun, rows: result }, null, JSON_INDENT)}\n`)
}

function isRow(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

function requireEnv(name: string): string {
    const value = process.env[name]
    if (value === undefined || value === '') {
        throw new Error(`${name} is required`)
    }
    return value
}

main().catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`)
    process.exit(1)
})

const JSON_INDENT = 2
