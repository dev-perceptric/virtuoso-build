import { isNil } from '@activepieces/core-utils'
import { PlatformRole, UserStatus } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../../core/db/repo-factory'
import { rejectedPromiseHandler } from '../../../helper/promise-handler'
import { userService } from '../../../user/user-service'
import { emailService } from '../../ce/email'
import { returnedRows } from '../../db/returned-rows'
import { vbPlanRules } from './plan-rules'
import { PLAN_RULES, PlanNotice } from './plan-types'
import { VbCompanyPlan, VbCompanyPlanEntity } from './plan.entities'

const companyPlanRepo = repoFactory(VbCompanyPlanEntity)

export const vbPlanAlert = (log: FastifyBaseLogger) => ({
    async tell({ platformId }: { platformId: string }): Promise<void> {
        const company = await companyPlanRepo().findOneBy({ platformId })
        if (isNil(company?.problem) || isNil(company.graceEndsAt) || !await vbPlanRules.applyTo({ platformId })) {
            return
        }
        const notice = noticeOf(company)
        if (isNil(notice) || company.told === notice || !await claim({ platformId, notice })) {
            return
        }
        log.info({ platform: { id: platformId }, notice: { kind: notice } }, '[vbPlanAlert#tell] Telling admins about their plan')
        rejectedPromiseHandler(emailAdmins({ platformId, notice, until: dayjs(company.graceEndsAt).format('D MMMM YYYY'), log }), log)
    },
})

function noticeOf(company: VbCompanyPlan): PlanNotice | null {
    const isLocked = vbPlanRules.isLocked(company)
    if (company.problem !== 'trial') {
        return isLocked ? 'read_only' : company.problem
    }
    if (isLocked) {
        return 'trial_over'
    }
    return dayjs(company.graceEndsAt).isAfter(dayjs().add(PLAN_RULES.trialReminderDays, 'day')) ? null : 'trial_ending'
}

async function emailAdmins({ platformId, notice, until, log }: EmailAdminsParams): Promise<void> {
    const admins = await userService(log).getByPlatformRole(platformId, PlatformRole.ADMIN)
    const active = admins.filter((admin) => admin.status === UserStatus.ACTIVE)
    await Promise.allSettled(active.map((admin) => emailService(log).sendPlanNotice({ email: admin.identity.email, notice, until })))
}

async function claim({ platformId, notice }: { platformId: string, notice: PlanNotice }): Promise<boolean> {
    const result: unknown = await companyPlanRepo().query('UPDATE "vb_company_plan" SET "told" = $2 WHERE "platformId" = $1 AND "problem" IS NOT NULL AND "told" IS DISTINCT FROM $2 RETURNING "id"', [platformId, notice])
    return returnedRows.count(result) === 1
}

type EmailAdminsParams = {
    platformId: string
    notice: PlanNotice
    until: string
    log: FastifyBaseLogger
}
