import { AiProviderCredentials, isNil } from '@activepieces/core-utils'
import { aiUtils } from '@activepieces/server-utils'
import { LanguageModel } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { ProviderScope } from '../../ai/ai-key-scope'
import { aiModelCandidates } from '../../ai/ai-model-candidates'
import { platformModelTierService } from '../../ai/platform-model-tier-service'
import { vbPlanRules } from '../billing/plans/plan-rules'
import { vbAiLimits } from './ai-limits'
import { vbAiMeter } from './ai-meter'
import { vbAiPrice } from './ai-price'
import { AiCall } from './ai-usage-types'
import { vbAiUsageService } from './ai-usage.service'
import { SharedModel, vbSharedKey } from './shared-key'

export const vbLocalModel = {
    async forProject({ tier, log, ...call }: ForProjectParams): Promise<LanguageModel> {
        const { platformId, projectId } = call
        await vbPlanRules.assertCanWrite({ platformId })
        const counts = vbAiLimits.enabledFor(platformId)
        const shared = counts ? vbSharedKey.read({ tier }) : null
        if (!isNil(shared) && !await vbAiUsageService(log).hasOwnKey({ platformId })) {
            return sharedModel({ shared, call, log })
        }
        const scope: ProviderScope = { type: 'project', projectId }
        const fast = tier === 'fast' ? await platformModelTierService.getFastForRun({ platformId, scope }) : null
        const chosen = fast ?? await platformModelTierService.getDefaultForRun({ platformId, scope })
        if (isNil(chosen)) {
            throw new Error('no_model_tier')
        }
        const { candidates } = await aiModelCandidates(log).resolve({ platformId, tierId: chosen.tier.id, scope })
        const [first] = candidates
        if (isNil(first)) {
            throw new Error('no_model_candidate')
        }
        const credentials = AiProviderCredentials.parse(first)
        const model = aiUtils.createModel({
            credentials,
            modelId: first.modelId,
            billing: null,
            platformId,
            providerConfigId: first.providerConfigId,
        })
        if (!counts) {
            return model
        }
        const { provider } = credentials
        const price = await vbAiPrice.find({ provider, modelId: first.modelId })
        return vbAiMeter.own({ model, call, provider, modelId: first.modelId, price, log })
    },
}

async function sharedModel({ shared, call, log }: { shared: SharedModel, call: AiCall, log: FastifyBaseLogger }): Promise<LanguageModel> {
    const { credentials, modelId } = shared
    const { provider } = credentials
    const price = await vbAiPrice.find({ provider, modelId })
    if (isNil(price)) {
        log.error({ model: { provider, id: modelId } }, '[vbLocalModel] The shared AI model has no known price, so it is not used. Set AP_VB_AI_PRICES')
        throw new Error('no_shared_model_price')
    }
    const model = aiUtils.createModel({ credentials, modelId, billing: null })
    return vbAiMeter.shared({ model, call, provider, modelId, price, log })
}

type ForProjectParams = AiCall & {
    tier: string
    log: FastifyBaseLogger
}
