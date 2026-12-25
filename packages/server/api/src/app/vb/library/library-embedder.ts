import { isNil, tryCatch } from '@activepieces/core-utils'
import { aiUtils } from '@activepieces/server-utils'
import { APICallError, embedMany } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { AiLimitReachedError, vbAiLimits } from '../ai/ai-limits'
import { ModelPrice, vbAiPrice } from '../ai/ai-price'
import { vbAiUsageService } from '../ai/ai-usage.service'
import { EmbeddingSettings, vbLibrarySettings } from './library-settings'
import { LibraryReader } from './library-types'
import { vbLibraryVectors } from './library-vectors'

export const vbLibraryEmbedder = {
    async model(): Promise<string | null> {
        const settings = vbLibrarySettings.embedding()
        return isNil(settings) || !await vbLibraryVectors.isReady() ? null : settings.modelId
    },
    async embed({ texts, reader, log }: { texts: string[], reader: LibraryReader, log: FastifyBaseLogger }): Promise<number[][]> {
        const settings = vbLibrarySettings.embedding()
        if (isNil(settings)) {
            throw new Error('no_embedding_key')
        }
        if (!vbAiLimits.enabledFor(reader.platformId)) {
            return (await call({ settings, texts })).embeddings
        }
        return metered({ settings, texts, reader, log })
    },
}

async function metered({ settings, texts, reader, log }: { settings: EmbeddingSettings, texts: string[], reader: LibraryReader, log: FastifyBaseLogger }): Promise<number[][]> {
    const { modelId, credentials: { provider } } = settings
    const price = await vbAiPrice.find({ provider, modelId }) ?? KNOWN_PRICES[modelId]
    if (isNil(price)) {
        log.error({ model: { provider, id: modelId } }, '[vbLibraryEmbedder] The embedding model has no known price, so it is not used. Set AP_VB_AI_PRICES')
        throw new Error('no_embedding_price')
    }
    const usage = vbAiUsageService(log)
    const guessedTokens = Math.ceil(Buffer.byteLength(texts.join('')) / BYTES_PER_TOKEN)
    const reservation = await usage.reserve({
        call: { ...reader, source: 'library' },
        provider,
        modelId,
        price,
        inputTokens: guessedTokens,
        wantedOutputTokens: 0,
    })
    if (isNil(reservation)) {
        throw new AiLimitReachedError()
    }
    const { data: result, error } = await tryCatch(() => call({ settings, texts }))
    if (isNil(result)) {
        if (APICallError.isInstance(error)) {
            await usage.release(reservation)
        }
        throw error
    }
    await usage.settle({ reservation, price, tokens: { input: result.tokens ?? guessedTokens, output: 0, cacheRead: 0, cacheWrite: 0 } })
    return result.embeddings
}

async function call({ settings, texts }: { settings: EmbeddingSettings, texts: string[] }): Promise<{ embeddings: number[][], tokens: number | null }> {
    const { model, providerOptions } = aiUtils.createEmbeddingModel({ ...settings, billing: null })
    const { embeddings, usage } = await embedMany({ model, values: texts, providerOptions, abortSignal: AbortSignal.timeout(CALL_TIMEOUT_MS) })
    return {
        embeddings: embeddings.map((embedding) => aiUtils.toStorageEmbedding(embedding)),
        tokens: Number.isFinite(usage.tokens) && usage.tokens > 0 ? usage.tokens : null,
    }
}

const CALL_TIMEOUT_MS = 60_000
const BYTES_PER_TOKEN = 3
const KNOWN_PRICES: Record<string, ModelPrice> = {
    'text-embedding-3-small': { input: 0.02, output: 0, cacheRead: 0.02, cacheWrite: 0.02 },
    'text-embedding-3-large': { input: 0.13, output: 0, cacheRead: 0.13, cacheWrite: 0.13 },
}
