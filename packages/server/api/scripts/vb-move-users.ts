import { isNil } from '@activepieces/core-utils'
import { DataSource, EntityManager } from 'typeorm'
import { QueryFn, vbUserMove } from './vb-user-move'

async function main(): Promise<void> {
    const url = process.env.AP_POSTGRES_URL
    if (isNil(url) || url === '') {
        throw new Error('AP_POSTGRES_URL is required')
    }
    const dryRun = process.env.VB_MOVE_DRY_RUN !== 'false'
    const dataSource = new DataSource({ type: 'postgres', url, synchronize: false, entities: [] })
    await dataSource.initialize()
    const report = await run({ dataSource, dryRun }).finally(() => dataSource.destroy())
    process.stdout.write(`${JSON.stringify(report, null, JSON_INDENT)}\n`)
}

async function run({ dataSource, dryRun }: { dataSource: DataSource, dryRun: boolean }): Promise<unknown> {
    const { operatorPlatformId, moves, skipped } = await vbUserMove.plan({ query: queryWith(dataSource.manager) })
    if (dryRun || isNil(operatorPlatformId)) {
        return { dryRun, operatorPlatformId, moves, skipped }
    }
    const moved: { email: string, platformId: string }[] = []
    for (const move of moves) {
        const result = await dataSource.transaction((manager) => vbUserMove.movePerson({ query: queryWith(manager), move, operatorPlatformId }))
        if (!isNil(result)) {
            moved.push({ email: move.email, platformId: result.platformId })
            process.stderr.write(`moved ${move.email}\n`)
        }
    }
    return { dryRun, operatorPlatformId, moved, skipped }
}

function queryWith(manager: EntityManager): QueryFn {
    return async ({ sql, params }) => {
        const rows: unknown = await manager.query(sql, params)
        return Array.isArray(rows) ? rows.filter(isRow) : []
    }
}

function isRow(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

main().catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`)
    process.exit(1)
})

const JSON_INDENT = 2
