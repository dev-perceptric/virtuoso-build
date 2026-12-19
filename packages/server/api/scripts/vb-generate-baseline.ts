import { DataSource } from 'typeorm'
import { commonProperties } from '../src/app/database/database-connection'

const VECTOR_TABLES = ['knowledge_base_chunk', 'tool_search_index']

async function main(): Promise<void> {
    const url = process.env.VB_BASELINE_URL
    if (url === undefined) {
        throw new Error('VB_BASELINE_URL is required')
    }
    const entities = commonProperties.entities.filter((entity) => !VECTOR_TABLES.includes(entity.options.name))
    const ds = new DataSource({ type: 'postgres', url, synchronize: false, subscribers: [], entities })
    await ds.initialize()
    await ds.synchronize(true)
    await ds.destroy()
}

main().then(() => process.exit(0)).catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`)
    process.exit(1)
})
