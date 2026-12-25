import { evlogSetup } from '@activepieces/server-utils'
import { databaseConnection } from './app/database/database-connection'
import { system } from './app/helper/system/system'
import { vbLibraryQueue } from './app/vb/library/library-queue'
import { vbLibrarySettings } from './app/vb/library/library-settings'

async function main(): Promise<void> {
    process.env.TZ = 'UTC'
    const log = system.globalLogger()
    process.on('SIGINT', () => stop('SIGINT'))
    process.on('SIGTERM', () => stop('SIGTERM'))
    if (!vbLibrarySettings.isOn()) {
        log.info('[indexer] Knowledge is off, so there is nothing to read')
        return
    }
    await databaseConnection().initialize()
    await waitForTables()
    await vbLibraryQueue(log).startIndexer()
}

async function waitForTables(): Promise<void> {
    for (let attempt = 0; attempt < TABLE_ATTEMPTS; attempt++) {
        const [row] = await databaseConnection().query('SELECT to_regclass(\'"vb_piece"\') IS NOT NULL AS "ready"')
        if (row?.ready === true) {
            return
        }
        await new Promise((resolve) => setTimeout(resolve, TABLE_WAIT_MS))
    }
    throw new Error('The app has not prepared the database yet')
}

function stop(signal: string): void {
    if (stopping) {
        return
    }
    stopping = true
    const log = system.globalLogger()
    log.info({ signal }, '[indexer] Stopping after the current page')
    vbLibraryQueue(log).close()
        .then(() => evlogSetup.flush())
        .then(() => process.exit(0))
        .catch(() => process.exit(1))
}

let stopping = false
const TABLE_ATTEMPTS = 120
const TABLE_WAIT_MS = 5000

main().catch((error: unknown) => {
    system.globalLogger().error({ error }, '[indexer] Could not start')
    process.exit(1)
})
