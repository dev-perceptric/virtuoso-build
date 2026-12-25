import { isNil, tryCatch } from '@activepieces/core-utils'
import { Queue, Worker } from 'bullmq'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { redisConnections, redisHelper } from '../../database/redis-connections'
import { returnedRows } from '../db/returned-rows'
import { PlaceChange } from './connections/connection-types'
import { vbLibraryLogins } from './connections/library-login.service'
import { vbLibraryEmbedder } from './library-embedder'
import { vbLibraryIndexer } from './library-indexer'
import { vbLibrarySettings } from './library-settings'
import { vbLibraryVectors } from './library-vectors'
import { VbSourceEntity } from './library.entity'
import { vbNotionLogins } from './notion/notion-login.service'
import { NotionItemChange } from './notion/notion-types'

const sourceRepo = repoFactory(VbSourceEntity)
const queues = new Map<string, Queue>()
let workers: Worker[] = []
let stopping = false

export const vbLibraryQueue = (log: FastifyBaseLogger) => ({
    async add({ sourceId }: { sourceId: string }): Promise<void> {
        await (await openQueue(QUEUE_NAME)).add(SYNC_JOB, { sourceId }, { jobId: sourceId, removeOnComplete: true, removeOnFail: true, attempts: 1 })
    },
    async addChange({ eventId, sourceId, change }: ChangeJob & { eventId: string }): Promise<void> {
        const jobId = `${eventId}-${sourceId}`
        await (await openQueue(CHANGES_QUEUE_NAME)).add(CHANGE_JOB, { sourceId, change }, { jobId, removeOnComplete: true, removeOnFail: true, attempts: CHANGE_TRIES, backoff: { type: 'exponential', delay: CHANGE_WAIT_MS } })
    },
    async lookForChanges(): Promise<void> {
        const sources = await sourceRepo().find({ select: ['id', 'kind', 'platformId'], where: { kind: 'confluence', status: 'ready' } })
        const jobs = sources.filter((source) => vbLibrarySettings.kindEnabledFor(source)).map(({ id }) => ({
            name: CHANGE_JOB,
            data: { sourceId: id, change: { type: 'recent' as const } },
            opts: { jobId: `recent-${id}`, removeOnComplete: true, removeOnFail: true, attempts: 1, delay: Math.floor(Math.random() * LOOK_SPREAD_MS) },
        }))
        await (await openQueue(CHANGES_QUEUE_NAME)).addBulk(jobs)
    },
    async startIndexer(): Promise<void> {
        stopping = false
        await vbLibraryVectors.ensure(log)
        await (await openQueue(QUEUE_NAME)).upsertJobScheduler(SWEEP_JOB, { every: SWEEP_EVERY_MS }, { name: SWEEP_JOB, opts: { removeOnComplete: true, removeOnFail: true } })
        const worker = new Worker(QUEUE_NAME, async (job) => {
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
        const changesWorker = new Worker(CHANGES_QUEUE_NAME, async (job) => {
            await vbLibraryIndexer(log).applyChange(ChangeJob.parse(job.data))
        }, { connection: await redisConnections.create(), concurrency: CHANGES_AT_ONCE, lockDuration: LOCK_MS, stalledInterval: LOCK_MS })
        redisHelper.logErrors({ emitter: changesWorker, source: 'vb-library-changes-worker' })
        changesWorker.on('failed', (job, error) => log.warn({ error, job: { id: job?.id, attemptsMade: job?.attemptsMade } }, '[vbLibraryQueue] A change could not be read yet'))
        changesWorker.on('completed', (job) => {
            const parsed = ChangeJob.safeParse(job.data)
            if (parsed.success && !stopping) {
                this.continueReading(parsed.data).catch((error: unknown) => log.warn({ error }, '[vbLibraryQueue] Could not read on after a change'))
            }
        })
        workers = [worker, changesWorker]
        await Promise.all(workers.map((started) => started.waitUntilReady()))
        await this.sweep()
        log.info('[vbLibraryQueue] Ready to read Knowledge')
    },
    async continueReading({ sourceId }: { sourceId: string }): Promise<void> {
        if (await vbLibraryIndexer(log).hasMoreToRead({ sourceId })) {
            await this.add({ sourceId })
        }
    },
    async sweep(): Promise<void> {
        await sourceRepo().query(STUCK_SQL)
        await vbNotionLogins(log).removeUnfinished()
        await vbLibraryLogins(log).removeUnfinished()
        await this.lookForChanges()
        const model = await vbLibraryEmbedder.model()
        const due = returnedRows.ids(await sourceRepo().query(DUE_SQL, [model]))
        await Promise.all(due.map((sourceId) => this.add({ sourceId })))
    },
    async close(): Promise<void> {
        stopping = true
        await tryCatch(() => Promise.all(workers.map((worker) => worker.close())))
        await tryCatch(() => Promise.all([...queues.values()].map((queue) => queue.close())))
        workers = []
        queues.clear()
    },
})

async function openQueue(name: string): Promise<Queue> {
    const known = queues.get(name)
    if (!isNil(known)) {
        return known
    }
    const queue = new Queue(name, { connection: await redisConnections.create() })
    redisHelper.logErrors({ emitter: queue, source: `${name}-queue` })
    const openedMeanwhile = queues.get(name)
    if (!isNil(openedMeanwhile)) {
        await queue.close()
        return openedMeanwhile
    }
    queues.set(name, queue)
    return queue
}

const QUEUE_NAME = 'vb-library'
const CHANGES_QUEUE_NAME = 'vb-library-changes'
const SYNC_JOB = 'sync'
const CHANGE_JOB = 'change'
const SWEEP_JOB = 'sweep'
const SOURCES_AT_ONCE = 2
const CHANGES_AT_ONCE = 3
const CHANGE_TRIES = 5
const CHANGE_WAIT_MS = 15 * 1000
const SWEEP_EVERY_MS = 5 * 60 * 1000
const LOOK_SPREAD_MS = 2 * 60 * 1000
const LOCK_MS = 5 * 60 * 1000
const SyncJob = z.object({ sourceId: z.string() })
const ChangeJob = z.object({ sourceId: z.string(), change: z.union([NotionItemChange, PlaceChange]) })
type ChangeJob = z.infer<typeof ChangeJob>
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
