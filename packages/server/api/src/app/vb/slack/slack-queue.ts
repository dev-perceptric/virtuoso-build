import { isNil, tryCatch } from '@activepieces/core-utils'
import { Queue } from 'bullmq'
import { FastifyBaseLogger } from 'fastify'
import { redisConnections, redisHelper } from '../../database/redis-connections'
import { SlackJob } from './slack-types'

let queue: Queue | null = null

export const vbSlackQueue = (log: FastifyBaseLogger) => ({
    async add(job: SlackJob): Promise<void> {
        await (await openQueue()).add(job.type, job, { attempts: 1, removeOnComplete: true, removeOnFail: true })
    },
    async tell(job: SlackJob): Promise<void> {
        const { error } = await tryCatch(() => this.add(job))
        if (!isNil(error)) {
            log.warn({ error, slackJob: { type: job.type } }, '[vbSlackQueue#tell] Slack will not hear about this')
        }
    },
    async close(): Promise<void> {
        const open = queue
        queue = null
        await tryCatch(async () => open?.close())
    },
})

async function openQueue(): Promise<Queue> {
    if (!isNil(queue)) {
        return queue
    }
    const opened = new Queue(SLACK_QUEUE_NAME, { connection: await redisConnections.create() })
    redisHelper.logErrors({ emitter: opened, source: 'vb-slack-queue' })
    if (!isNil(queue)) {
        await opened.close()
        return queue
    }
    queue = opened
    return opened
}

export const SLACK_QUEUE_NAME = 'vb-slack'
