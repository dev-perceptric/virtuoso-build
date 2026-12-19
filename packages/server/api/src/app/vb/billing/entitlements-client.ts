import { ActivepiecesError, ErrorCode, isNil, tryCatch, VbLimitCode } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { AxiosInstance, isAxiosError } from 'axios'
import { FastifyBaseLogger } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { distributedStore } from '../../database/redis-connections'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { projectRepo } from '../../project/project-service'

let httpClient: AxiosInstance | null = null

export const vbEntitlements = (log: FastifyBaseLogger) => ({
    enabled(): boolean {
        return !isNil(internalBaseUrl()) && !isNil(internalToken())
    },
    async workspaceOf(projectId: string): Promise<string | null> {
        if (!this.enabled()) {
            return null
        }
        const cacheKey = workspaceCacheKey(projectId)
        const cached = await distributedStore.get<string>(cacheKey)
        if (!isNil(cached)) {
            return cached.length === 0 ? null : cached
        }
        const project = await projectRepo().findOne({ select: ['id', 'externalId'], where: { id: projectId } })
        const workspaceId = project?.externalId ?? null
        await distributedStore.put(cacheKey, workspaceId ?? '', WORKSPACE_CACHE_TTL_SECONDS)
        return workspaceId
    },
    async forProject(projectId: string): Promise<AutomationEntitlements | null> {
        const workspaceId = await this.workspaceOf(projectId)
        if (isNil(workspaceId)) {
            return null
        }
        return this.forWorkspace(workspaceId)
    },
    async forWorkspace(workspaceId: string): Promise<AutomationEntitlements | null> {
        const cacheKey = entitlementsCacheKey(workspaceId)
        const cached = await distributedStore.get<unknown>(cacheKey)
        const parsedCache = AutomationEntitlements.safeParse(cached)
        if (parsedCache.success) {
            return parsedCache.data
        }
        const { data: response, error } = await tryCatch(() => client().get(`/api/internal/automations/entitlements/${encodeURIComponent(workspaceId)}`))
        if (!isNil(error) || isNil(response)) {
            log.warn({ workspace: { id: workspaceId }, error }, '[vbEntitlements] Could not load entitlements, allowing the request')
            return null
        }
        const entitlements = AutomationEntitlements.parse(response.data)
        await distributedStore.put(cacheKey, entitlements, ENTITLEMENTS_CACHE_TTL_SECONDS)
        return entitlements
    },
    async countRun({ projectId, runId }: { projectId: string, runId: string }): Promise<RunCount | null> {
        const workspaceId = await this.workspaceOf(projectId)
        if (isNil(workspaceId)) {
            return null
        }
        const { data: response, error } = await tryCatch(() => client().post('/api/internal/automations/usage/run', { workspaceId, runId }))
        if (!isNil(error) || isNil(response)) {
            if (isAxiosError(error) && error.response?.status === StatusCodes.PAYMENT_REQUIRED) {
                await markRunsUsedUp({ workspaceId, forWorkspace: (id) => this.forWorkspace(id) })
                return { ok: false, used: null, limit: null }
            }
            log.warn({ workspace: { id: workspaceId }, flowRun: { id: runId }, error }, '[vbEntitlements] Could not count the run')
            return null
        }
        const count = RunCount.parse(response.data)
        await updateRunsUsed({ workspaceId, used: count.used })
        return count
    },
    async forward({ workspaceId, method, segments, query, body }: ForwardParams): Promise<ForwardResult> {
        const path = ['/api/internal/automations/workspaces', workspaceId, ...segments].map((segment, index) => index === 0 ? segment : encodeURIComponent(segment)).join('/')
        const { data: response, error } = await tryCatch(() => client().request({ method, url: path, params: query, data: body, validateStatus: () => true }))
        if (!isNil(error) || isNil(response)) {
            log.warn({ workspace: { id: workspaceId }, error }, '[vbEntitlements] Could not reach VirtuosoBuild')
            return { status: StatusCodes.BAD_GATEWAY, data: { code: 'vb_unreachable' } }
        }
        return { status: response.status, data: response.data }
    },
    async workspaceName(workspaceId: string): Promise<WorkspaceInfo | null> {
        const { data: response, error } = await tryCatch(() => client().get(`/api/internal/automations/workspaces/${encodeURIComponent(workspaceId)}`))
        if (!isNil(error) || isNil(response)) {
            return null
        }
        return WorkspaceInfo.parse(response.data)
    },
})

export const vbLimitError = ({ limitCode, entitlements, message, limit, usage, requiredPlan }: VbLimitErrorParams): ActivepiecesError => {
    return new ActivepiecesError({
        code: ErrorCode.VB_PLAN_LIMIT,
        params: {
            limitCode,
            requiredPlan: requiredPlan !== undefined ? requiredPlan : nextPlanOf(entitlements),
            limit,
            usage,
            message,
        },
    }, message)
}

function nextPlanOf(entitlements: AutomationEntitlements | null): string | null {
    return isNil(entitlements) ? null : nextPlan(entitlements.plan)
}

function nextPlan(plan: string): string | null {
    const index = PLAN_ORDER.indexOf(plan)
    if (index < 0 || index === PLAN_ORDER.length - 1) {
        return null
    }
    return PLAN_ORDER[index + 1]
}

async function updateRunsUsed({ workspaceId, used }: { workspaceId: string, used: number | null }): Promise<void> {
    if (isNil(used)) {
        return
    }
    const cacheKey = entitlementsCacheKey(workspaceId)
    const parsed = AutomationEntitlements.safeParse(await distributedStore.get<unknown>(cacheKey))
    if (!parsed.success) {
        return
    }
    await distributedStore.put(cacheKey, { ...parsed.data, runsUsed: used }, ENTITLEMENTS_CACHE_TTL_SECONDS)
}

async function markRunsUsedUp({ workspaceId, forWorkspace }: { workspaceId: string, forWorkspace: (id: string) => Promise<AutomationEntitlements | null> }): Promise<void> {
    const entitlements = await forWorkspace(workspaceId)
    if (isNil(entitlements)) {
        return
    }
    await distributedStore.put(entitlementsCacheKey(workspaceId), { ...entitlements, runsUsed: entitlements.runsPerMonth }, ENTITLEMENTS_CACHE_TTL_SECONDS)
}

function client(): AxiosInstance {
    httpClient ??= safeHttp.createAxios({
        baseURL: internalBaseUrl() ?? undefined,
        timeout: REQUEST_TIMEOUT_MS,
        headers: { Authorization: `Bearer ${internalToken() ?? ''}` },
    })
    return httpClient
}

function internalBaseUrl(): string | null {
    const webUrl = system.get(AppSystemProp.VB_WEB_URL)
    if (isNil(webUrl) || webUrl.length === 0) {
        return null
    }
    return webUrl.endsWith('/') ? webUrl.slice(0, -1) : webUrl
}

function internalToken(): string | null {
    const token = system.get(AppSystemProp.VB_INTERNAL_TOKEN)
    return isNil(token) || token.length === 0 ? null : token
}

function workspaceCacheKey(projectId: string): string {
    return `vb:project-workspace:v1:${projectId}`
}

function entitlementsCacheKey(workspaceId: string): string {
    return `vb:entitlements:v1:${workspaceId}`
}

const REQUEST_TIMEOUT_MS = 5000
const WORKSPACE_CACHE_TTL_SECONDS = 86400
const ENTITLEMENTS_CACHE_TTL_SECONDS = 60
const PLAN_ORDER = ['free', 'starter', 'pro', 'business', 'agency']

export const AutomationEntitlements = z.object({
    workspaceId: z.string(),
    plan: z.string(),
    activeFlows: z.number(),
    runsPerMonth: z.number(),
    runsUsed: z.number(),
    agents: z.number(),
    minScheduleMinutes: z.number(),
    retentionDays: z.number(),
    maxConcurrentRuns: z.number(),
    pieceTier: z.enum(['free', 'paid']),
    aiTiers: z.array(z.enum(['fast', 'smart'])),
})
export type AutomationEntitlements = z.infer<typeof AutomationEntitlements>

const RunCount = z.object({
    ok: z.boolean(),
    used: z.number().nullable(),
    limit: z.number().nullable(),
})
export type RunCount = z.infer<typeof RunCount>

const WorkspaceInfo = z.object({
    name: z.string(),
    plan: z.string(),
})
export type WorkspaceInfo = z.infer<typeof WorkspaceInfo>

type ForwardParams = {
    workspaceId: string
    method: 'GET' | 'POST' | 'DELETE'
    segments: string[]
    query: Record<string, string>
    body: unknown
}

type ForwardResult = {
    status: number
    data: unknown
}

type VbLimitErrorParams = {
    limitCode: VbLimitCode
    entitlements: AutomationEntitlements | null
    requiredPlan?: string | null
    message: string
    limit?: number
    usage?: number
}
