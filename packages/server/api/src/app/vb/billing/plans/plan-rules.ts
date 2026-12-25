import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { EntityManager } from 'typeorm'
import { repoFactory } from '../../../core/db/repo-factory'
import { AppSystemProp } from '../../../helper/system/system-props'
import { companySpaces } from '../../companies/company-spaces'
import { vbSwitches } from '../../switches'
import { VbCompanyPlanEntity, VbPlan, VbPlanEntity } from './plan.entities'

const planRepo = repoFactory(VbPlanEntity)
const companyPlanRepo = repoFactory(VbCompanyPlanEntity)

export const vbPlanRules = {
    isOnFor({ platformId }: CompanyParams): boolean {
        return vbSwitches.isOnFor({ prop: AppSystemProp.VB_PAID_PLANS, platformId })
    },
    async applyTo({ platformId }: CompanyParams): Promise<boolean> {
        return vbPlanRules.isOnFor({ platformId }) && !await companySpaces.isServerOperator({ platformId })
    },
    async planOf({ platformId, manager }: CompanyParams & { manager?: EntityManager }): Promise<VbPlan | null> {
        if (!await vbPlanRules.applyTo({ platformId })) {
            return null
        }
        const company = await companyPlanRepo(manager).findOneBy({ platformId })
        return isNil(company?.planId) ? planRepo(manager).findOneBy({ isStart: true }) : planRepo(manager).findOneBy({ id: company.planId })
    },
    async aiUsdByCompany(): Promise<Map<string, number>> {
        const [start, plans, companies] = await Promise.all([planRepo().findOneBy({ isStart: true }), planRepo().find(), companyPlanRepo().find({ select: ['platformId', 'planId'] })])
        const amounts = new Map(plans.map((plan) => [plan.id, plan.aiUsd]))
        const chosen = companies.flatMap(({ platformId, planId }): [string, number][] => {
            const aiUsd = isNil(planId) ? undefined : amounts.get(planId)
            return isNil(aiUsd) ? [] : [[platformId, aiUsd]]
        })
        return new Map([...chosen, ...(isNil(start) ? [] : [[ANY_COMPANY, start.aiUsd] as const])])
    },
    isLocked(company: { problem: string | null, graceEndsAt: Date | string | null } | null): boolean {
        return !isNil(company?.problem) && !isNil(company.graceEndsAt) && !dayjs(company.graceEndsAt).isAfter(dayjs())
    },
    async isReadOnly({ platformId }: CompanyParams): Promise<boolean> {
        if (!vbPlanRules.isOnFor({ platformId })) {
            return false
        }
        const company = await companyPlanRepo().findOne({ select: ['id', 'problem', 'graceEndsAt'], where: { platformId } })
        return vbPlanRules.isLocked(company) && !await companySpaces.isServerOperator({ platformId })
    },
    async assertCanWrite({ platformId }: CompanyParams): Promise<void> {
        if (await vbPlanRules.isReadOnly({ platformId })) {
            throw new ActivepiecesError({ code: ErrorCode.VB_PLAN_LIMIT, params: { limitCode: 'plan_read_only', requiredPlan: null, message: READ_ONLY_TEXT } })
        }
    },
    isReadOnlyError(error: unknown): boolean {
        return error instanceof ActivepiecesError && error.error.code === ErrorCode.VB_PLAN_LIMIT && error.error.params.limitCode === 'plan_read_only'
    },
}

export const PLAN_READ_ONLY = 'plan_read_only'
export const READ_ONLY_TEXT = 'Your company can only look at things for now, because its plan needs attention. An admin can fix this on the Plan page.'
export const ANY_COMPANY = '*'

type CompanyParams = {
    platformId: string
}
