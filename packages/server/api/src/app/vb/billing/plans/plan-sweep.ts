import { isNil, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../../core/db/repo-factory'
import { AppSystemProp } from '../../../helper/system/system-props'
import { SystemJobName } from '../../../helper/system-jobs/common'
import { systemJobHandlers } from '../../../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../../../helper/system-jobs/system-job'
import { PlatformEntity } from '../../../platform/platform.entity'
import { vbSwitches } from '../../switches'
import { vbCompanyPlans } from './company-plan.service'
import { vbPlanRules } from './plan-rules'
import { VbCompanyPlanEntity } from './plan.entities'

const platformRepo = repoFactory(PlatformEntity)
const companyPlanRepo = repoFactory(VbCompanyPlanEntity)

export const vbPlanSweep = (log: FastifyBaseLogger) => ({
    async register(): Promise<void> {
        systemJobHandlers.registerJobHandler(SystemJobName.VB_PLAN_SWEEP, () => this.run())
        await systemJobsSchedule(log).upsertJob({
            job: { name: SystemJobName.VB_PLAN_SWEEP, data: {}, jobId: SystemJobName.VB_PLAN_SWEEP },
            schedule: { type: 'repeated', cron: EVERY_HOUR },
            customConfig: ONE_ATTEMPT,
        })
    },
    async run(): Promise<void> {
        if (!vbSwitches.isOn(AppSystemProp.VB_PAID_PLANS)) {
            return
        }
        const [platforms, companies] = await Promise.all([platformRepo().find({ select: ['id'] }), companyPlanRepo().find()])
        const known = new Map(companies.map((company) => [company.platformId, company]))
        for (const { id: platformId } of platforms) {
            const { error } = await tryCatch(async () => {
                if (!await vbPlanRules.applyTo({ platformId })) {
                    return
                }
                const company = known.get(platformId)
                const isStale = !isNil(company?.customerId) && (isNil(company.checkedAt) || dayjs(company.checkedAt).isBefore(dayjs().subtract(1, 'day')))
                if (isStale) {
                    await vbCompanyPlans(log).refresh({ platformId })
                }
                await vbCompanyPlans(log).checkPeople({ platformId })
            })
            if (!isNil(error)) {
                log.warn({ error, platform: { id: platformId } }, '[vbPlanSweep#run] Could not check the plan of a company')
            }
        }
    },
})

const EVERY_HOUR = '17 * * * *'
const ONE_ATTEMPT = { attempts: 1, removeOnComplete: true, removeOnFail: true }
