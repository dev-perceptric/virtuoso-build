import { isNil } from '@activepieces/core-utils'
import { ConsumableFeatureId, RunEnvironment } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { BillingProvider, billingProvider, CreditUsageSource, ShouldBlockOnCreditsParams, TrackFeatureParams } from '../../platform/billing-provider'
import { vbEntitlements } from './entitlements-client'
import { vbPlanRules } from './plans/plan-rules'

export const vbBillingProvider = (log: FastifyBaseLogger): BillingProvider => ({
    ...billingProvider.defaults(log),
    async trackFeature(params: TrackFeatureParams): Promise<void> {
        if (params.featureId !== ConsumableFeatureId.AP_CREDITS || params.source !== CreditUsageSource.FLOW_RUN) {
            return
        }
        if (params.properties.environment !== RunEnvironment.PRODUCTION) {
            return
        }
        await vbEntitlements(log).countRun({ projectId: params.properties.projectId, runId: params.properties.flowRunId })
    },
    async shouldBlockOnCredits({ platformId, projectId }: ShouldBlockOnCreditsParams): Promise<boolean> {
        if (await vbPlanRules.isReadOnly({ platformId })) {
            return true
        }
        if (isNil(projectId)) {
            return false
        }
        const entitlements = await vbEntitlements(log).forProject(projectId)
        return !isNil(entitlements) && entitlements.runsUsed >= entitlements.runsPerMonth
    },
})
