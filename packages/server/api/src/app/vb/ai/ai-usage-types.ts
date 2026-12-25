import { BaseModelSchema } from '@activepieces/core-utils'
import { z } from 'zod'

export const AiUsageSource = z.enum(['chat', 'agent', 'flow', 'library'])
export type AiUsageSource = z.infer<typeof AiUsageSource>

export const VbAiUsage = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: z.string(),
    source: AiUsageSource,
    agentId: z.string().nullable(),
    agentName: z.string().nullable(),
    provider: z.string(),
    model: z.string(),
    sharedKey: z.boolean(),
    status: z.enum(['pending', 'done']),
    inputTokens: z.number(),
    outputTokens: z.number(),
    costUsd: z.number().nullable(),
})
export type VbAiUsage = z.infer<typeof VbAiUsage>

export const VbAiLimit = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    limitUsd: z.number().nullable(),
    ceilingUsd: z.number().nullable(),
    warnedMonth: z.string().nullable(),
    stoppedMonth: z.string().nullable(),
})
export type VbAiLimit = z.infer<typeof VbAiLimit>

export const AiLimitState = z.enum(['ok', 'near', 'stopped'])
export type AiLimitState = z.infer<typeof AiLimitState>

export const AiUsageLine = z.object({
    source: AiUsageSource,
    agentId: z.string().nullable(),
    agentName: z.string().nullable(),
    costUsd: z.number(),
    calls: z.number(),
})
export type AiUsageLine = z.infer<typeof AiUsageLine>

export const AiUsageSummary = z.object({
    enabled: z.boolean(),
    month: z.string(),
    key: z.enum(['shared', 'own', 'none']),
    state: AiLimitState,
    usedUsd: z.number(),
    limitUsd: z.number(),
    ceilingUsd: z.number(),
    ownKeyUsd: z.number(),
    unpricedCalls: z.number(),
    lines: z.array(AiUsageLine),
})
export type AiUsageSummary = z.infer<typeof AiUsageSummary>

export const CompanyAiUsage = z.object({
    platformId: z.string(),
    name: z.string(),
    usedUsd: z.number(),
    ownKeyUsd: z.number(),
    limitUsd: z.number(),
    ceilingUsd: z.number(),
    state: AiLimitState,
})
export type CompanyAiUsage = z.infer<typeof CompanyAiUsage>

export type AiCall = {
    platformId: string
    projectId: string
    source: AiUsageSource
    agent?: { id: string, name: string }
}
