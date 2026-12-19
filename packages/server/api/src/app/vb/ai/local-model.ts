import { AiProviderCredentials, isNil } from '@activepieces/core-utils'
import { aiUtils } from '@activepieces/server-utils'
import { LanguageModel } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { ProviderScope } from '../../ai/ai-key-scope'
import { aiModelCandidates } from '../../ai/ai-model-candidates'
import { platformModelTierService } from '../../ai/platform-model-tier-service'

export const vbLocalModel = {
    async forProject({ platformId, projectId, tier, log }: ForProjectParams): Promise<LanguageModel> {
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
        return aiUtils.createModel({
            credentials: AiProviderCredentials.parse(first),
            modelId: first.modelId,
            billing: null,
            platformId,
            providerConfigId: first.providerConfigId,
        })
    },
}

type ForProjectParams = {
    platformId: string
    projectId: string
    tier: string
    log: FastifyBaseLogger
}
