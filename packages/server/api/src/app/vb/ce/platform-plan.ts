import { apId, isNil } from '@activepieces/core-utils'
import { OPEN_SOURCE_PLAN, PlatformPlan, PlatformPlanLimits, PlatformUsage } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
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
    async checkUsersExceededLimit(_params: { platformId: string, entityManager?: EntityManager, additionalSeatsNeeded?: number }): Promise<void> {
        return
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
