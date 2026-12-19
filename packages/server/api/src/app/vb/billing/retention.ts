import { isNil } from '@activepieces/core-utils'
import { apDayjs } from '@activepieces/server-utils'
import { FlowRunStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In, IsNull, LessThan, Not } from 'typeorm'
import { fileRepo } from '../../file/file.service'
import { s3Helper } from '../../file/s3-helper'
import { flowRunRepo } from '../../flows/flow-run/flow-run-service'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobHandlers } from '../../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { projectRepo } from '../../project/project-service'
import { vbEntitlements } from './entitlements-client'

export const vbRetention = (log: FastifyBaseLogger) => ({
    async register(): Promise<void> {
        systemJobHandlers.registerJobHandler(SystemJobName.VB_RETENTION, () => this.run())
        await systemJobsSchedule(log).upsertJob({
            job: { name: SystemJobName.VB_RETENTION, data: {}, jobId: SystemJobName.VB_RETENTION },
            schedule: { type: 'repeated', cron: NIGHTLY },
            customConfig: ONE_ATTEMPT,
        })
    },
    async run(): Promise<void> {
        if (!vbEntitlements(log).enabled()) {
            return
        }
        const projects = await projectRepo().find({
            select: ['id', 'externalId'],
            where: { externalId: Not(IsNull()) },
        })
        const deletedCount = await projects.reduce(async (previous, project) => {
            const total = await previous
            return total + await purgeProject({ projectId: project.id, workspaceId: project.externalId, log })
        }, Promise.resolve(0))
        log.info({ deletedCount }, '[vbRetention] Removed old run logs')
    },
})

async function purgeProject({ projectId, workspaceId, log }: { projectId: string, workspaceId: string | null | undefined, log: FastifyBaseLogger }): Promise<number> {
    if (isNil(workspaceId)) {
        return 0
    }
    const entitlements = await vbEntitlements(log).forWorkspace(workspaceId)
    if (isNil(entitlements)) {
        return 0
    }
    const cutoff = apDayjs().subtract(entitlements.retentionDays, 'day').toISOString()
    return purgeBatches({ projectId, cutoff, log, deletedSoFar: 0 })
}

async function purgeBatches({ projectId, cutoff, log, deletedSoFar }: { projectId: string, cutoff: string, log: FastifyBaseLogger, deletedSoFar: number }): Promise<number> {
    if (deletedSoFar >= MAX_FILES_PER_PROJECT) {
        return deletedSoFar
    }
    const runs = await flowRunRepo().find({
        select: ['id', 'logsFileId'],
        where: {
            projectId,
            logsFileId: Not(IsNull()),
            finishTime: LessThan(cutoff),
            status: In(FINISHED_STATUSES),
        },
        take: BATCH_SIZE,
    })
    const fileIds = runs.flatMap((run) => isNil(run.logsFileId) ? [] : [run.logsFileId])
    if (fileIds.length === 0) {
        return deletedSoFar
    }
    const files = await fileRepo().find({ select: ['id', 's3Key'], where: { id: In(fileIds), projectId } })
    const s3Keys = files.flatMap((file) => isNil(file.s3Key) ? [] : [file.s3Key])
    if (s3Keys.length > 0) {
        await s3Helper(log).deleteFiles(s3Keys)
    }
    await fileRepo().delete({ id: In(files.map((file) => file.id)), projectId })
    await flowRunRepo().update({ id: In(runs.map((run) => run.id)), projectId }, { logsFileId: null })
    return purgeBatches({ projectId, cutoff, log, deletedSoFar: deletedSoFar + files.length })
}

const NIGHTLY = '17 3 * * *'
const ONE_ATTEMPT = { attempts: 1, removeOnComplete: true, removeOnFail: true }
const BATCH_SIZE = 500
const MAX_FILES_PER_PROJECT = 50_000
const FINISHED_STATUSES = [
    FlowRunStatus.SUCCEEDED,
    FlowRunStatus.FAILED,
    FlowRunStatus.TIMEOUT,
    FlowRunStatus.QUOTA_EXCEEDED,
    FlowRunStatus.MEMORY_LIMIT_EXCEEDED,
    FlowRunStatus.LOG_SIZE_EXCEEDED,
    FlowRunStatus.CANCELED,
    FlowRunStatus.INTERNAL_ERROR,
]
