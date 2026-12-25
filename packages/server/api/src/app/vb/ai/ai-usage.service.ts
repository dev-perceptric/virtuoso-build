import { ActivepiecesError, AIProviderName, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { z } from 'zod'
import { AIProviderEntity } from '../../ai/ai-provider-entity'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { rejectedPromiseHandler } from '../../helper/promise-handler'
import { ANY_COMPANY, vbPlanRules } from '../billing/plans/plan-rules'
import { companySpaces } from '../companies/company-spaces'
import { vbAiLimitAlert } from './ai-limit-alert'
import { vbAiLimits } from './ai-limits'
import { ModelPrice, TokenCount, vbAiPrice } from './ai-price'
import { AiCall, AiLimitState, AiUsageLine, AiUsageSource, AiUsageSummary, CompanyAiUsage, VbAiLimit } from './ai-usage-types'
import { VbAiLimitEntity, VbAiUsageEntity } from './ai-usage.entity'
import { vbSharedKey } from './shared-key'

dayjs.extend(utc)

const usageRepo = repoFactory(VbAiUsageEntity)
const limitRepo = repoFactory(VbAiLimitEntity)
const providerRepo = repoFactory(AIProviderEntity)

export const vbAiUsageService = (log: FastifyBaseLogger) => ({
    async reserve({ call, provider, modelId, price, inputTokens, wantedOutputTokens }: ReserveParams): Promise<Reservation | null> {
        const planUsd = await planUsdOf(call)
        const reservation = await transaction(async (manager) => {
            const limits = limitsOf({ limit: await lockLimit({ manager, platformId: call.platformId }), planUsd })
            const used = await usedOnSharedKey({ manager, platformId: call.platformId })
            const inputPrice = { ...price, input: Math.max(price.input, price.cacheWrite) }
            const inputCost = vbAiPrice.costUsd({ price: inputPrice, tokens: { ...NO_TOKENS, input: inputTokens } })
            const left = limits.limitUsd - used - inputCost
            const outputTokens = Math.min(wantedOutputTokens, vbAiPrice.outputTokensFor({ price, usd: left }))
            if (left <= 0 || outputTokens < Math.min(wantedOutputTokens, SMALLEST_ANSWER_TOKENS)) {
                return null
            }
            const id = apId()
            await usageRepo(manager).insert({
                ...rowOf({ call, provider, modelId }),
                id,
                sharedKey: true,
                status: 'pending',
                costUsd: inputCost + vbAiPrice.costUsd({ price, tokens: { ...NO_TOKENS, output: outputTokens } }),
            })
            return { id, platformId: call.platformId, outputTokens }
        })
        if (isNil(reservation)) {
            const { error } = await tryCatch(() => notify({ platformId: call.platformId, stopped: true, log }))
            if (!isNil(error)) {
                log.warn({ error, platform: { id: call.platformId } }, '[vbAiUsageService#reserve] Could not tell admins about the limit')
            }
        }
        return reservation
    },
    async settle({ reservation, price, tokens }: SettleParams): Promise<void> {
        await usageRepo().update({ id: reservation.id, platformId: reservation.platformId }, {
            status: 'done',
            ...(isNil(tokens) ? {} : {
                inputTokens: tokens.input,
                outputTokens: tokens.output,
                costUsd: vbAiPrice.costUsd({ price, tokens }),
            }),
        })
        rejectedPromiseHandler(notify({ platformId: reservation.platformId, stopped: false, log }), log)
    },
    async release({ id, platformId }: Pick<Reservation, 'id' | 'platformId'>): Promise<void> {
        await usageRepo().delete({ id, platformId })
    },
    async recordOwnKey({ call, provider, modelId, price, tokens }: RecordOwnKeyParams): Promise<void> {
        await usageRepo().insert({
            ...rowOf({ call, provider, modelId }),
            id: apId(),
            sharedKey: false,
            status: 'done',
            inputTokens: tokens.input,
            outputTokens: tokens.output,
            costUsd: isNil(price) ? null : vbAiPrice.costUsd({ price, tokens }),
        })
    },
    async hasOwnKey({ platformId }: { platformId: string }): Promise<boolean> {
        return providerRepo().existsBy({ platformId })
    },
    async state({ platformId }: { platformId: string }): Promise<AiLimitState> {
        if (await this.hasOwnKey({ platformId })) {
            return 'ok'
        }
        const [limit, usedUsd, planUsd] = await Promise.all([limitRepo().findOneBy({ platformId }), usedOnSharedKey({ platformId }), planUsdOf({ platformId })])
        return stateOf({ limit, usedUsd, planUsd })
    },
    async used({ platformId }: { platformId: string }): Promise<{ usedUsd: number, hasOwnKey: boolean }> {
        const [usedUsd, hasOwnKey] = await Promise.all([usedOnSharedKey({ platformId }), this.hasOwnKey({ platformId })])
        return { usedUsd, hasOwnKey }
    },
    async startAgain({ platformId }: { platformId: string }): Promise<void> {
        await saveLimit({ platformId, change: {} })
    },
    async summary({ platformId }: { platformId: string }): Promise<AiUsageSummary> {
        const [limit, planUsd, ownKey, rows] = await Promise.all([
            limitRepo().findOneBy({ platformId }),
            planUsdOf({ platformId }),
            this.hasOwnKey({ platformId }),
            usageRepo().query(BREAKDOWN_SQL, [platformId, monthStart()]),
        ])
        const groups = z.array(UsageGroup).parse(rows)
        const usedUsd = sumCost(groups.filter((group) => group.sharedKey))
        const sharedKey = isNil(vbSharedKey.read({ tier: 'smart' })) ? 'none' : 'shared'
        return {
            enabled: vbAiLimits.enabledFor(platformId),
            month: currentMonth(),
            key: ownKey ? 'own' : sharedKey,
            state: ownKey ? 'ok' : stateOf({ limit, usedUsd, planUsd }),
            usedUsd,
            ...limitsOf({ limit, planUsd }),
            ownKeyUsd: sumCost(groups.filter((group) => !group.sharedKey)),
            unpricedCalls: groups.reduce((total, group) => total + group.unpriced, 0),
            lines: linesOf(groups),
        }
    },
    async companies(): Promise<CompanyAiUsage[]> {
        const rows = z.array(CompanyRow).parse(await usageRepo().query(COMPANIES_SQL, [monthStart(), COMPANY_LIST_LIMIT]))
        const [amounts, operatorId] = await Promise.all([vbPlanRules.aiUsdByCompany(), companySpaces.operatorId()])
        return rows.map(({ platformId, name, usedUsd, ownKeyUsd, ...limit }) => {
            const hasPlan = platformId !== operatorId && vbPlanRules.isOnFor({ platformId })
            const planUsd = hasPlan ? amounts.get(platformId) ?? amounts.get(ANY_COMPANY) ?? null : null
            return { platformId, name, usedUsd, ownKeyUsd, ...limitsOf({ limit, planUsd }), state: stateOf({ limit, usedUsd, planUsd }) }
        })
    },
    async setLimit({ platformId, limitUsd }: { platformId: string, limitUsd: number }): Promise<void> {
        const { ceilingUsd } = limitsOf({ limit: await limitRepo().findOneBy({ platformId }), planUsd: await planUsdOf({ platformId }) })
        if (limitUsd > ceilingUsd) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: `The limit can be at most $${ceilingUsd}` } })
        }
        await saveLimit({ platformId, change: { limitUsd } })
    },
    async setCeiling({ platformId, ceilingUsd }: { platformId: string, ceilingUsd: number | null }): Promise<void> {
        await saveLimit({ platformId, change: { ceilingUsd } })
    },
})

async function notify({ platformId, stopped, log }: { platformId: string, stopped: boolean, log: FastifyBaseLogger }): Promise<void> {
    const [limit, usedUsd, planUsd] = await Promise.all([limitRepo().findOneBy({ platformId }), usedOnSharedKey({ platformId }), planUsdOf({ platformId })])
    const { limitUsd } = limitsOf({ limit, planUsd })
    if (stopped) {
        await vbAiLimitAlert(log).send({ kind: 'stopped', platformId, month: currentMonth(), usedUsd, limitUsd })
        return
    }
    if (usedUsd >= limitUsd * WARN_AT) {
        await vbAiLimitAlert(log).send({ kind: 'near', platformId, month: currentMonth(), usedUsd, limitUsd })
    }
}

async function lockLimit({ manager, platformId }: { manager: EntityManager, platformId: string }): Promise<VbAiLimit | null> {
    await limitRepo(manager).createQueryBuilder().insert().values({ id: apId(), platformId }).orIgnore().execute()
    return limitRepo(manager).findOne({ where: { platformId }, lock: { mode: 'pessimistic_write' } })
}

async function saveLimit({ platformId, change }: { platformId: string, change: Partial<Pick<VbAiLimit, 'limitUsd' | 'ceilingUsd'>> }): Promise<void> {
    await transaction(async (manager) => {
        await lockLimit({ manager, platformId })
        await limitRepo(manager).update({ platformId }, { ...change, warnedMonth: null, stoppedMonth: null })
    })
}

async function usedOnSharedKey({ manager, platformId }: { manager?: EntityManager, platformId: string }): Promise<number> {
    const rows = await usageRepo(manager).query(USED_SQL, [platformId, monthStart()])
    return z.array(z.object({ used: z.coerce.number() })).parse(rows)[0]?.used ?? 0
}

async function planUsdOf({ platformId }: { platformId: string }): Promise<number | null> {
    return (await vbPlanRules.planOf({ platformId }))?.aiUsd ?? null
}

function limitsOf({ limit, planUsd }: { limit: Pick<VbAiLimit, 'limitUsd' | 'ceilingUsd'> | null, planUsd: number | null }): { limitUsd: number, ceilingUsd: number } {
    const ceilingUsd = limit?.ceilingUsd ?? planUsd ?? vbAiLimits.defaultCeilingUsd()
    return { ceilingUsd, limitUsd: Math.min(limit?.limitUsd ?? ceilingUsd, ceilingUsd) }
}

function stateOf({ limit, usedUsd, planUsd }: { limit: Pick<VbAiLimit, 'limitUsd' | 'ceilingUsd' | 'stoppedMonth'> | null, usedUsd: number, planUsd: number | null }): AiLimitState {
    const { limitUsd } = limitsOf({ limit, planUsd })
    if (limit?.stoppedMonth === currentMonth() || usedUsd >= limitUsd) {
        return 'stopped'
    }
    return usedUsd >= limitUsd * WARN_AT ? 'near' : 'ok'
}

function linesOf(groups: UsageGroup[]): AiUsageLine[] {
    const keyOf = (group: UsageGroup): string => `${group.source}:${group.agentId ?? ''}`
    const keys = [...new Set(groups.map(keyOf))]
    return keys.flatMap((key) => {
        const same = groups.filter((group) => keyOf(group) === key)
        const [first] = same
        if (isNil(first)) {
            return []
        }
        return [{
            source: first.source,
            agentId: first.agentId,
            agentName: first.agentName,
            costUsd: sumCost(same),
            calls: same.reduce((total, group) => total + group.calls, 0),
        }]
    }).sort((a, b) => b.costUsd - a.costUsd)
}

function sumCost(groups: UsageGroup[]): number {
    return groups.reduce((total, group) => total + group.costUsd, 0)
}

function rowOf({ call, provider, modelId }: { call: AiCall, provider: AIProviderName, modelId: string }) {
    return {
        platformId: call.platformId,
        projectId: call.projectId,
        source: call.source,
        agentId: call.agent?.id ?? null,
        agentName: call.agent?.name ?? null,
        provider,
        model: modelId,
    }
}

function monthStart(): string {
    return dayjs.utc().startOf('month').toISOString()
}

function currentMonth(): string {
    return dayjs.utc().format('YYYY-MM')
}

const WARN_AT = 0.8
const SMALLEST_ANSWER_TOKENS = 500
const COMPANY_LIST_LIMIT = 500
const NO_TOKENS: TokenCount = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
const USED_SQL = 'SELECT COALESCE(SUM("costUsd"), 0) AS "used" FROM "vb_ai_usage" WHERE "platformId" = $1 AND "created" >= $2 AND "sharedKey"'
const BREAKDOWN_SQL = `
    SELECT "source", "agentId", (ARRAY_AGG("agentName" ORDER BY "created" DESC))[1] AS "agentName", "sharedKey",
        COALESCE(SUM("costUsd"), 0) AS "costUsd", COUNT(*) AS "calls", COUNT(*) FILTER (WHERE "costUsd" IS NULL) AS "unpriced"
    FROM "vb_ai_usage" WHERE "platformId" = $1 AND "created" >= $2
    GROUP BY "source", "agentId", "sharedKey"
`
const COMPANIES_SQL = `
    SELECT "platform"."id" AS "platformId", "platform"."name" AS "name", "limit"."limitUsd", "limit"."ceilingUsd", "limit"."stoppedMonth",
        COALESCE(SUM("usage"."costUsd") FILTER (WHERE "usage"."sharedKey"), 0) AS "usedUsd",
        COALESCE(SUM("usage"."costUsd") FILTER (WHERE NOT "usage"."sharedKey"), 0) AS "ownKeyUsd"
    FROM "platform"
    LEFT JOIN "vb_ai_limit" "limit" ON "limit"."platformId" = "platform"."id"
    LEFT JOIN "vb_ai_usage" "usage" ON "usage"."platformId" = "platform"."id" AND "usage"."created" >= $1
    GROUP BY "platform"."id", "platform"."name", "limit"."limitUsd", "limit"."ceilingUsd", "limit"."stoppedMonth"
    ORDER BY "usedUsd" DESC, "platform"."name" ASC
    LIMIT $2
`

const UsageGroup = z.object({
    source: AiUsageSource,
    agentId: z.string().nullable(),
    agentName: z.string().nullable(),
    sharedKey: z.boolean(),
    costUsd: z.coerce.number(),
    calls: z.coerce.number(),
    unpriced: z.coerce.number(),
})
type UsageGroup = z.infer<typeof UsageGroup>

const CompanyRow = z.object({
    platformId: z.string(),
    name: z.string(),
    limitUsd: z.number().nullable(),
    ceilingUsd: z.number().nullable(),
    stoppedMonth: z.string().nullable(),
    usedUsd: z.coerce.number(),
    ownKeyUsd: z.coerce.number(),
})

export type Reservation = {
    id: string
    platformId: string
    outputTokens: number
}

type ReserveParams = {
    call: AiCall
    provider: AIProviderName
    modelId: string
    price: ModelPrice
    inputTokens: number
    wantedOutputTokens: number
}

type SettleParams = {
    reservation: Reservation
    price: ModelPrice
    tokens: TokenCount | null
}

type RecordOwnKeyParams = {
    call: AiCall
    provider: AIProviderName
    modelId: string
    price: ModelPrice | null
    tokens: TokenCount
}
