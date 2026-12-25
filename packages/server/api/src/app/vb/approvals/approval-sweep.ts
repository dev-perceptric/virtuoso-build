import { FastifyBaseLogger } from 'fastify'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobHandlers } from '../../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { vbAgentService } from '../agents/agent.service'
import { vbApprovalDecisions } from './approval-decisions'
import { vbApprovalService } from './approval.service'

export const vbApprovalSweep = (log: FastifyBaseLogger) => ({
    async register(): Promise<void> {
        systemJobHandlers.registerJobHandler(SystemJobName.VB_APPROVAL_SWEEP, () => this.run())
        await systemJobsSchedule(log).upsertJob({
            job: { name: SystemJobName.VB_APPROVAL_SWEEP, data: {}, jobId: SystemJobName.VB_APPROVAL_SWEEP },
            schedule: { type: 'repeated', cron: EVERY_FIVE_MINUTES },
            customConfig: ONE_ATTEMPT,
        })
    },
    async run(): Promise<void> {
        const expired = await vbApprovalService(log).takeExpired()
        const interrupted = await vbApprovalService(log).takeInterrupted()
        await Promise.allSettled([...expired, ...interrupted].map((approval) => vbApprovalDecisions(log).carryOn(approval)))
        await vbAgentService(log).resumeForgotten()
        await vbAgentService(log).failInterrupted()
        log.info({ expired: { count: expired.length }, interrupted: { count: interrupted.length } }, '[vbApprovalSweep] Checked waiting approvals')
    },
})

const EVERY_FIVE_MINUTES = '*/5 * * * *'
const ONE_ATTEMPT = { attempts: 1, removeOnComplete: true, removeOnFail: true }
