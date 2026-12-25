import { AIProviderName, isNil, tryCatch } from '@activepieces/core-utils'
import { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4GenerateResult } from '@ai-sdk/provider'
import { APICallError, LanguageModel, wrapLanguageModel } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { AiLimitReachedError } from './ai-limits'
import { ModelPrice, TokenCount } from './ai-price'
import { AiCall } from './ai-usage-types'
import { vbAiUsageService } from './ai-usage.service'

export const vbAiMeter = {
    shared({ price, ...meter }: SharedMeterParams): LanguageModel {
        return metered({
            model: meter.model,
            generate: async ({ model, params }) => {
                const usage = vbAiUsageService(meter.log)
                const reservation = await usage.reserve({
                    call: meter.call,
                    provider: meter.provider,
                    modelId: meter.modelId,
                    price,
                    inputTokens: estimateInputTokens(params),
                    wantedOutputTokens: params.maxOutputTokens ?? DEFAULT_OUTPUT_TOKENS,
                })
                if (isNil(reservation)) {
                    throw new AiLimitReachedError()
                }
                const { data: result, error } = await tryCatch(async () => model.doGenerate({ ...params, maxOutputTokens: reservation.outputTokens }))
                if (isNil(result)) {
                    if (wasNotCharged(error)) {
                        await usage.release(reservation)
                    }
                    throw error
                }
                await keepAnswer({ record: () => usage.settle({ reservation, price, tokens: tokensOf(result) }), log: meter.log })
                return result
            },
        })
    },
    own({ price, ...meter }: OwnMeterParams): LanguageModel {
        return metered({
            model: meter.model,
            generate: async ({ model, params }) => {
                const result = await model.doGenerate(params)
                const tokens = tokensOf(result) ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
                await keepAnswer({
                    record: () => vbAiUsageService(meter.log).recordOwnKey({ call: meter.call, provider: meter.provider, modelId: meter.modelId, price, tokens }),
                    log: meter.log,
                })
                return result
            },
        })
    },
}

function metered({ model, generate }: { model: LanguageModel, generate: Generate }): LanguageModel {
    if (typeof model === 'string') {
        throw new Error('A metered model has to be a model object')
    }
    return wrapLanguageModel({
        model,
        middleware: {
            specificationVersion: 'v4',
            wrapGenerate: ({ model: inner, params }) => generate({ model: inner, params }),
            wrapStream: async () => {
                throw new Error('Streaming is not metered')
            },
        },
    })
}

async function keepAnswer({ record, log }: { record: () => Promise<void>, log: FastifyBaseLogger }): Promise<void> {
    const { error } = await tryCatch(record)
    if (!isNil(error)) {
        log.error({ error }, '[vbAiMeter] Could not record what an AI call used')
    }
}

function wasNotCharged(error: unknown): boolean {
    return APICallError.isInstance(error) && error.statusCode !== OK_STATUS
}

function tokensOf({ usage }: LanguageModelV4GenerateResult): TokenCount | null {
    if (isNil(usage.inputTokens.total) || isNil(usage.outputTokens.total)) {
        return null
    }
    return {
        input: usage.inputTokens.total,
        output: usage.outputTokens.total,
        cacheRead: usage.inputTokens.cacheRead ?? 0,
        cacheWrite: usage.inputTokens.cacheWrite ?? 0,
    }
}

function estimateInputTokens({ prompt, tools, responseFormat }: LanguageModelV4CallOptions): number {
    return Math.ceil(Buffer.byteLength(JSON.stringify({ prompt, tools, responseFormat })) / BYTES_PER_TOKEN)
}

const BYTES_PER_TOKEN = 3
const DEFAULT_OUTPUT_TOKENS = 8000
const OK_STATUS = 200

type Generate = (options: { model: LanguageModelV4, params: LanguageModelV4CallOptions }) => Promise<LanguageModelV4GenerateResult>

type MeterParams = {
    model: LanguageModel
    call: AiCall
    provider: AIProviderName
    modelId: string
    log: FastifyBaseLogger
}

type SharedMeterParams = MeterParams & { price: ModelPrice }
type OwnMeterParams = MeterParams & { price: ModelPrice | null }
