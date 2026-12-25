import { AIProviderName, isNil, tryCatch } from '@activepieces/core-utils'
import { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4GenerateResult, LanguageModelV4StreamResult, LanguageModelV4Usage } from '@ai-sdk/provider'
import { APICallError, LanguageModel, wrapLanguageModel } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { AiLimitReachedError } from './ai-limits'
import { ModelPrice, TokenCount } from './ai-price'
import { AiCall } from './ai-usage-types'
import { Reservation, vbAiUsageService } from './ai-usage.service'
import { watchedStream } from './watched-stream'

export const vbAiMeter = {
    shared({ price, ...meter }: SharedMeterParams): LanguageModel {
        const usage = vbAiUsageService(meter.log)
        const reserve = async (params: LanguageModelV4CallOptions): Promise<Reservation> => {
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
            return reservation
        }
        const runReserved = async <T>({ params, run }: { params: LanguageModelV4CallOptions, run: (limited: LanguageModelV4CallOptions) => PromiseLike<T> }): Promise<{ result: T, reservation: Reservation }> => {
            const reservation = await reserve(params)
            const { data: result, error } = await tryCatch(async () => run({ ...params, maxOutputTokens: reservation.outputTokens }))
            if (isNil(result)) {
                if (wasNotCharged(error)) {
                    await usage.release(reservation)
                }
                else if (params.abortSignal?.aborted === true) {
                    await keepAnswer({ record: () => usage.settle({ reservation, price, tokens: { ...NO_TOKENS, input: estimateInputTokens(params) } }), log: meter.log })
                }
                throw error
            }
            return { result, reservation }
        }
        return metered({
            model: meter.model,
            generate: async ({ model, params }) => {
                const { result, reservation } = await runReserved({ params, run: (limited) => model.doGenerate(limited) })
                await keepAnswer({ record: () => usage.settle({ reservation, price, tokens: tokensOf(result) }), log: meter.log })
                return result
            },
            stream: async ({ model, params }) => {
                const { result, reservation } = await runReserved({ params, run: (limited) => model.doStream(limited) })
                return watched({ result, params, record: (tokens) => usage.settle({ reservation, price, tokens }), log: meter.log })
            },
        })
    },
    own({ price, ...meter }: OwnMeterParams): LanguageModel {
        const record = (tokens: TokenCount): Promise<void> => vbAiUsageService(meter.log).recordOwnKey({ call: meter.call, provider: meter.provider, modelId: meter.modelId, price, tokens })
        return metered({
            model: meter.model,
            generate: async ({ model, params }) => {
                const result = await model.doGenerate(params)
                await keepAnswer({ record: () => record(tokensOf(result) ?? NO_TOKENS), log: meter.log })
                return result
            },
            stream: async ({ model, params }) => watched({ result: await model.doStream(params), params, record, log: meter.log }),
        })
    },
}

function metered({ model, generate, stream }: { model: LanguageModel, generate: Generate, stream: Stream }): LanguageModel {
    if (typeof model === 'string') {
        throw new Error('A metered model has to be a model object')
    }
    return wrapLanguageModel({
        model,
        middleware: {
            specificationVersion: 'v4',
            wrapGenerate: ({ model: inner, params }) => generate({ model: inner, params }),
            wrapStream: ({ model: inner, params }) => stream({ model: inner, params }),
        },
    })
}

function watched({ result, params, record, log }: WatchedParams): LanguageModelV4StreamResult {
    return {
        ...result,
        stream: watchedStream.watch({
            stream: result.stream,
            signal: params.abortSignal,
            onEnd: ({ usage, outputBytes }) => {
                const counted = isNil(usage) ? null : tokensOf({ usage })
                const estimated = { ...NO_TOKENS, input: estimateInputTokens(params), output: Math.ceil(outputBytes / BYTES_PER_TOKEN) }
                return keepAnswer({ record: () => record(counted ?? estimated), log })
            },
        }),
    }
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

function tokensOf({ usage }: { usage: LanguageModelV4Usage }): TokenCount | null {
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
const NO_TOKENS: TokenCount = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

type Generate = (options: { model: LanguageModelV4, params: LanguageModelV4CallOptions }) => Promise<LanguageModelV4GenerateResult>
type Stream = (options: { model: LanguageModelV4, params: LanguageModelV4CallOptions }) => Promise<LanguageModelV4StreamResult>

type MeterParams = {
    model: LanguageModel
    call: AiCall
    provider: AIProviderName
    modelId: string
    log: FastifyBaseLogger
}

type SharedMeterParams = MeterParams & { price: ModelPrice }
type OwnMeterParams = MeterParams & { price: ModelPrice | null }

type WatchedParams = {
    result: LanguageModelV4StreamResult
    params: LanguageModelV4CallOptions
    record: (tokens: TokenCount) => Promise<void>
    log: FastifyBaseLogger
}
