import { AIProviderName, isNil } from '@activepieces/core-utils'
import { modelCatalog } from '@activepieces/server-utils'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'

export const vbAiPrice = {
    async find({ provider, modelId }: { provider: AIProviderName, modelId: string }): Promise<ModelPrice | null> {
        const fixed = fixedPrices().get(modelId)
        if (!isNil(fixed)) {
            return fixed
        }
        const known = (await modelCatalog.load()).lookup({ provider, modelId })
        if (isNil(known?.inputCostPerMillionTokens) || isNil(known.outputCostPerMillionTokens)) {
            return null
        }
        return {
            input: known.inputCostPerMillionTokens,
            output: known.outputCostPerMillionTokens,
            cacheRead: known.cacheReadCostPerMillionTokens ?? known.inputCostPerMillionTokens,
            cacheWrite: known.cacheWriteCostPerMillionTokens ?? known.inputCostPerMillionTokens * CACHE_WRITE_MARKUP,
        }
    },
    costUsd({ price, tokens }: { price: ModelPrice, tokens: TokenCount }): number {
        const fresh = Math.max(tokens.input - tokens.cacheRead - tokens.cacheWrite, 0)
        const total = fresh * price.input
            + tokens.cacheRead * price.cacheRead
            + tokens.cacheWrite * price.cacheWrite
            + tokens.output * price.output
        return total / TOKENS_PER_MILLION
    },
    outputTokensFor({ price, usd }: { price: ModelPrice, usd: number }): number {
        return price.output === 0 ? Number.POSITIVE_INFINITY : Math.floor(usd * TOKENS_PER_MILLION / price.output)
    },
}

function fixedPrices(): Map<string, ModelPrice> {
    const entries = (system.get(AppSystemProp.VB_AI_PRICES) ?? '').split(',').flatMap((entry) => {
        const match = FIXED_PRICE.exec(entry.trim())
        if (isNil(match)) {
            return []
        }
        const input = Number(match[2])
        const output = Number(match[3])
        const price: ModelPrice = { input, output, cacheRead: input, cacheWrite: input * CACHE_WRITE_MARKUP }
        return [[match[1], price] as const]
    })
    return new Map(entries)
}

const FIXED_PRICE = /^(.+)=(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/
const CACHE_WRITE_MARKUP = 1.25
const TOKENS_PER_MILLION = 1_000_000

export type ModelPrice = {
    input: number
    output: number
    cacheRead: number
    cacheWrite: number
}

export type TokenCount = {
    input: number
    output: number
    cacheRead: number
    cacheWrite: number
}
