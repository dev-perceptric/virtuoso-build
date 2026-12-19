import { isNil } from '@activepieces/core-utils'
import { JobData, RunEnvironment, WorkerJobType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { redisConnections } from '../../database/redis-connections'
import { InterceptorResult, InterceptorVerdict, JobInterceptor } from '../../workers/job-queue/job-interceptor'
import { vbEntitlements } from './entitlements-client'

export const vbConcurrency = {
    async tryTake({ projectId, jobId, maxRuns }: { projectId: string, jobId: string, maxRuns: number }): Promise<boolean> {
        const redis = await redisConnections.useExisting()
        const now = Date.now()
        const result = await redis.eval(
            TAKE_SLOT_SCRIPT,
            1,
            runningKey(projectId),
            now.toString(),
            LEASE_MS.toString(),
            maxRuns.toString(),
            jobId,
        )
        return result === 1
    },
    async release({ projectId, jobId }: { projectId: string, jobId: string }): Promise<void> {
        const redis = await redisConnections.useExisting()
        await redis.zrem(runningKey(projectId), jobId)
    },
    admit,
}

export const vbConcurrencyInterceptor: JobInterceptor = {
    async preDispatch({ jobId, jobData, log }): Promise<InterceptorResult> {
        return admit({ jobId, jobData, log })
    },
    async onJobFinished({ jobId, jobData }: { jobId: string, jobData: JobData, failed: boolean, log: FastifyBaseLogger }): Promise<void> {
        const projectId = productionRunProject(jobData)
        if (isNil(projectId)) {
            return
        }
        await vbConcurrency.release({ projectId, jobId })
    },
}

async function admit({ jobId, jobData, log }: { jobId: string, jobData: JobData, log: FastifyBaseLogger }): Promise<InterceptorResult> {
    const projectId = productionRunProject(jobData)
    if (isNil(projectId)) {
        return { verdict: InterceptorVerdict.ALLOW }
    }
    const entitlements = await vbEntitlements(log).forProject(projectId)
    if (isNil(entitlements)) {
        return { verdict: InterceptorVerdict.ALLOW }
    }
    const taken = await vbConcurrency.tryTake({ projectId, jobId, maxRuns: entitlements.maxConcurrentRuns })
    if (taken) {
        return { verdict: InterceptorVerdict.ALLOW }
    }
    log.info({ job: { id: jobId }, project: { id: projectId } }, '[vbConcurrency] Workspace is at its run limit, waiting')
    return { verdict: InterceptorVerdict.REJECT, delayInMs: RETRY_DELAY_MS }
}

function productionRunProject(jobData: JobData): string | null {
    if (jobData.jobType !== WorkerJobType.EXECUTE_FLOW || jobData.environment !== RunEnvironment.PRODUCTION) {
        return null
    }
    return jobData.projectId
}

function runningKey(projectId: string): string {
    return `vb:running:${projectId}`
}

const LEASE_MS = 900_000
const RETRY_DELAY_MS = 10_000
const TAKE_SLOT_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local lease = tonumber(ARGV[2])
local maxRuns = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - lease)
if redis.call('ZSCORE', key, member) then
    redis.call('ZADD', key, now, member)
    return 1
end
if redis.call('ZCARD', key) >= maxRuns then
    return 0
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, lease)
return 1
`
