import { isNil, tryCatch } from '@activepieces/core-utils'
import { Queue, Worker } from 'bullmq'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { redisConnections, redisHelper } from '../../database/redis-connections'
import { returnedRows } from '../db/returned-rows'
import { vbLibraryEmbedder } from './library-embedder'
import { vbLibraryIndexer } from './library-indexer'
import { vbLibraryVectors } from './library-vectors'
import { VbSourceEntity } from './library.entity'

const sourceRepo = repoFactory(VbSourceEntity)
let queue: Queue | null = null
let worker: Worker | null = null
let stopping = false

export const vbLibraryQueue = (log: FastifyBaseLogger) => ({
    async add({ sourceId }: { sourceId: string }): Promise<void> {
        await (await openQueue()).add(SYNC_JOB, { sourceId }, { jobId: sourceId, removeOnComplete: true, removeOnFail: true, attempts: 1 })
    },
    async startIndexer(): Promise<void> {
        stopping = false
        await vbLibraryVectors.ensure(log)
        await (await openQueue()).upsertJobScheduler(SWEEP_JOB, { every: SWEEP_EVERY_MS }, { name: SWEEP_JOB, opts: { removeOnComplete: true, removeOnFail: true } })
        worker = new Worker(QUEUE_NAME, async (job) => {
            if (job.name === SWEEP_JOB) {
                await this.sweep()
                return
            }
            const { sourceId } = SyncJob.parse(job.data)
            await vbLibraryIndexer(log).sync({ sourceId, isStopping: () => stopping })
        }, { connection: await redisConnections.create(), concurrency: SOURCES_AT_ONCE, lockDuration: LOCK_MS, stalledInterval: LOCK_MS })
        redisHelper.logErrors({ emitter: worker, source: 'vb-library-worker' })
        worker.on('failed', (job, error) => {
            log.warn({ error, job: { id: job?.id, type: job?.name } }, '[vbLibraryQueue] A reading job failed')
            const parsed = SyncJob.safeParse(job?.data)
            if (parsed.success) {
                vbLibraryIndexer(log).markInterrupted(parsed.data).catch(() => undefined)
            }
        })
        worker.on('completed', (job) => {
            const parsed = SyncJob.safeParse(job.data)
            if (parsed.success && !stopping) {
                this.continueReading(parsed.data).catch((error: unknown) => log.warn({ error }, '[vbLibraryQueue] Could not look for files added meanwhile'))
            }
        })
        await worker.waitUntilReady()
        await this.sweep()
        log.info('[vbLibraryQueue] Ready to read websites and files')
    },
    async continueReading({ sourceId }: { sourceId: string }): Promise<void> {
        if (await vbLibraryIndexer(log).hasMoreToRead({ sourceId })) {
            await this.add({ sourceId })
        }
    },
    async sweep(): Promise<void> {
        await sourceRepo().query(STUCK_SQL)
        const model = await vbLibraryEmbedder.model()
        const due = returnedRows.ids(await sourceRepo().query(DUE_SQL, [model]))
        await Promise.all(due.map((sourceId) => this.add({ sourceId })))
    },
    async close(): Promise<void> {
        stopping = true
        await tryCatch(async () => worker?.close())
        await tryCatch(async () => queue?.close())
        worker = null
        queue = null
    },
})

async function openQueue(): Promise<Queue> {
    if (isNil(queue)) {
        queue = new Queue(QUEUE_NAME, { connection: await redisConnections.create() })
        redisHelper.logErrors({ emitter: queue, source: 'vb-library-queue' })
    }
    return queue
}

const QUEUE_NAME = 'vb-library'
const SYNC_JOB = 'sync'
const SWEEP_JOB = 'sweep'
const SOURCES_AT_ONCE = 2
const SWEEP_EVERY_MS = 5 * 60 * 1000
const LOCK_MS = 5 * 60 * 1000
const SyncJob = z.object({ sourceId: z.string() })
const STUCK_SQL = `
    UPDATE "vb_source" SET "status" = 'failed', "error" = 'interrupted', "nextSyncAt" = now() + interval '1 day', "updated" = now()
    WHERE "status" = 'reading' AND "updated" < now() - interval '30 minutes'
`
const DUE_SQL = `
    SELECT "source"."id" FROM "vb_source" "source"
    WHERE "source"."status" <> 'reading' AND (
        ("source"."status" = 'waiting' AND "source"."updated" < now() - interval '1 minute')
        OR "source"."nextSyncAt" <= now()
        OR ($1::varchar IS NOT NULL AND "source"."status" = 'ready' AND "source"."embeddedWith" IS DISTINCT FROM $1 AND "source"."lastTriedAt" < now() - interval '6 hours')
        OR EXISTS (SELECT 1 FROM "vb_document" "document" WHERE "document"."sourceId" = "source"."id" AND "document"."status" = 'waiting' AND "document"."created" < now() - interval '1 minute')
    )
    ORDER BY "source"."nextSyncAt" ASC NULLS FIRST LIMIT 50
`
