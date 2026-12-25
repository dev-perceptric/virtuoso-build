import { ActivepiecesError, apId, ErrorCode, isNil } from '@activepieces/core-utils'
import { OPEN_SOURCE_PLAN, PlatformPlan, PlatformPlanLimits, PlatformUsage } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { userService } from '../../user/user-service'
import { userInvitationsService } from '../../user-invitations/user-invitation.service'
import { vbPlanRules } from '../billing/plans/plan-rules'
import { PlatformPlanEntity } from './platform-plan.entity'

export const platformPlanRepo = repoFactory(PlatformPlanEntity)

export const platformPlanService = (log: FastifyBaseLogger) => ({
    async getOrCreateForPlatform(platformId: string): Promise<PlatformPlan> {
        const existing = await platformPlanRepo().findOneBy({ platformId })
        if (!isNil(existing)) {
            return existing
        }
        return createDefaultPlan({ platformId, log })
    },
    async onPlatformCreated(platformId: string): Promise<PlatformPlan> {
        return this.getOrCreateForPlatform(platformId)
    },
    async update({ platformId, ...limits }: { platformId: string } & Partial<PlatformPlanLimits>): Promise<PlatformPlan> {
        await this.getOrCreateForPlatform(platformId)
        await platformPlanRepo().update({ platformId }, limits)
        return platformPlanRepo().findOneByOrFail({ platformId })
    },
    async getUsage(_platformId: string): Promise<PlatformUsage | undefined> {
        return undefined
    },
    async checkActiveFlowsExceededLimit(_platformId: string): Promise<void> {
        return
    },
    async checkUsersExceededLimit({ platformId, entityManager, additionalSeatsNeeded = 1 }: { platformId: string, entityManager?: EntityManager, additionalSeatsNeeded?: number }): Promise<void> {
        const plan = await vbPlanRules.planOf({ platformId })
        if (isNil(plan?.people) || additionalSeatsNeeded === 0) {
            return
        }
        await entityManager?.query('SELECT "id" FROM "platform" WHERE "id" = $1 FOR UPDATE', [platformId])
        const [people, invited] = await Promise.all([
            userService(log).countActiveByPlatformId({ platformId, entityManager }),
            userInvitationsService(log).countReservedSeats({ platformId, entityManager }),
        ])
        if (people + invited + additionalSeatsNeeded > plan.people) {
            throw new ActivepiecesError({
                code: ErrorCode.VB_PLAN_LIMIT,
                params: {
                    limitCode: 'plan_people_limit',
                    requiredPlan: null,
                    limit: plan.people,
                    usage: people + invited,
                    message: `Your plan has room for ${plan.people} ${plan.people === 1 ? 'person' : 'people'}. Pick a bigger plan on the Plan page to add more.`,
                },
            })
        }
    },
})

export const projectLimitsService = (_log: FastifyBaseLogger) => ({
    async checkActiveFlowsExceededLimit(_params: { projectId: string, platformId?: string }): Promise<void> {
        return
    },
})

async function createDefaultPlan({ platformId, log }: { platformId: string, log: FastifyBaseLogger }): Promise<PlatformPlan> {
    log.info({ platform: { id: platformId } }, 'Creating default platform plan')
    await platformPlanRepo().upsert({
        id: apId(),
        platformId,
        ...OPEN_SOURCE_PLAN,
        usersLimit: null,
        scheduledUsersLimit: null,
        licenseKey: null,
        licenseExpiresAt: null,
        projectsLimit: null,
        activeFlowsLimit: null,
        workerGroupId: null,
        plan: null,
    }, ['platformId'])
    return platformPlanRepo().findOneByOrFail({ platformId })
}
