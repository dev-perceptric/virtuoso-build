import { isNil, tryCatch } from '@activepieces/core-utils'
import { Worker } from 'bullmq'
import { FastifyBaseLogger } from 'fastify'
import { redisConnections, redisHelper } from '../../database/redis-connections'
import { SLACK_QUEUE_NAME, vbSlackQueue } from './slack-queue'
import { vbSlackRelay } from './slack-relay'
import { vbSlackSettings } from './slack-settings'
import { SlackJob } from './slack-types'

let worker: Worker | null = null

export const vbSlackWorker = (log: FastifyBaseLogger) => ({
    async start(): Promise<void> {
        if (!vbSlackSettings.isOn()) {
            return
        }
        const { error } = await tryCatch(async () => {
            const started = new Worker(SLACK_QUEUE_NAME, async (job) => {
                const data = SlackJob.parse(job.data)
                await vbSlackRelay(log).handle({ job: data, onStarted: (placeholderTs) => job.updateData({ ...data, placeholderTs }) })
            }, { connection: await redisConnections.create(), concurrency: AT_ONCE, lockDuration: LOCK_MS, stalledInterval: LOCK_MS, maxStalledCount: 0 })
            worker = started
            redisHelper.logErrors({ emitter: started, source: 'vb-slack-worker' })
            started.on('failed', (job, failure) => {
                log.warn({ error: failure, slackJob: { type: job?.name } }, '[vbSlackWorker] A Slack message could not be handled')
                const data = SlackJob.safeParse(job?.data)
                if (data.success) {
                    vbSlackRelay(log).sayFailed(data.data).catch((sayError: unknown) => log.warn({ error: sayError }, '[vbSlackWorker] Slack could not be told'))
                }
            })
            await started.waitUntilReady()
        })
        if (!isNil(error)) {
            log.error({ error }, '[vbSlackWorker] Could not start answering in Slack')
        }
    },
    async stop(): Promise<void> {
        const running = worker
        worker = null
        await tryCatch(async () => running?.close())
        await vbSlackQueue(log).close()
    },
})

const AT_ONCE = 10
const LOCK_MS = 60 * 1000
