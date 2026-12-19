import { timingSafeEqual } from 'crypto'
import { readFileSync } from 'fs'
import { IncomingMessage, ServerResponse } from 'http'
import path from 'path'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { createVbAgentService, VbAgentService } from './vb-agent-service'
import { createVbWorkspaceActions, VbWorkspaceActions } from './vb-internal-actions'
import { createVbWorkspaceData, VbWorkspaceData } from './vb-internal-workspace-data'

export function createVbInternalApi({ token, plans, defaultPlan = 'free', postToolCall }: CreateVbInternalApiParams): VbInternalApi {
    const workspacePlans = new Map<string, PlanId>(Object.entries(plans))
    const countedRuns = new Map<string, string>()
    const runsByWorkspace = new Map<string, number>()
    const data = createVbWorkspaceData()
    const actions = createVbWorkspaceActions({ planAiTiers: (workspaceId) => entitlements(workspaceId).aiTiers })
    const agents = createVbAgentService({
        token,
        planAiTiers: (workspaceId) => entitlements(workspaceId).aiTiers,
        spend: (change) => actions.spend(change),
        refund: (change) => actions.refund(change),
        postToolCall,
    })

    function planOf(workspaceId: string): PlanId {
        return workspacePlans.get(workspaceId) ?? defaultPlan
    }

    function entitlements(workspaceId: string): AutomationEntitlements {
        const plan = planOf(workspaceId)
        const limits = PLAN_LIMITS[plan]
        return {
            workspaceId,
            plan,
            activeFlows: limits.activeFlows,
            runsPerMonth: limits.runsPerMonth,
            runsUsed: runsByWorkspace.get(usageKey(workspaceId)) ?? 0,
            agents: limits.agents,
            minScheduleMinutes: limits.minScheduleMinutes,
            retentionDays: limits.retentionDays,
            maxConcurrentRuns: MAX_CONCURRENT_RUNS,
            pieceTier: limits.pieceTier,
            aiTiers: limits.pieceTier === 'free' ? ['fast'] : ['fast', 'smart'],
        }
    }

    function countRun({ workspaceId, runId }: { workspaceId: string, runId: string }): { status: number, body: unknown } {
        const limit = PLAN_LIMITS[planOf(workspaceId)].runsPerMonth
        const key = usageKey(workspaceId)
        const used = runsByWorkspace.get(key) ?? 0
        if (countedRuns.has(runId)) {
            return { status: StatusCodes.OK, body: { ok: true, used, limit } }
        }
        if (used >= limit) {
            return { status: StatusCodes.PAYMENT_REQUIRED, body: { code: 'automation_run_limit', requiredPlan: nextPlan(planOf(workspaceId)), used, limit } }
        }
        countedRuns.set(runId, workspaceId)
        runsByWorkspace.set(key, used + 1)
        return { status: StatusCodes.OK, body: { ok: true, used: used + 1, limit } }
    }

    async function handle({ req, res }: { req: IncomingMessage, res: ServerResponse }): Promise<boolean> {
        if (await agents.handle({ req, res })) {
            return true
        }
        const url = new URL(req.url ?? '/', 'http://localhost')
        if (!url.pathname.startsWith(INTERNAL_PREFIX)) {
            return false
        }
        if (!hasToken({ header: req.headers.authorization, token })) {
            send({ res, status: StatusCodes.UNAUTHORIZED, body: { error: 'unauthorized' } })
            return true
        }
        const rest = url.pathname.slice(INTERNAL_PREFIX.length).split('/').filter((part) => part.length > 0).map(decodeURIComponent)
        if (req.method === 'GET' && rest[0] === 'entitlements' && rest.length === PATH_WITH_ID) {
            send({ res, status: StatusCodes.OK, body: entitlements(rest[1]) })
            return true
        }
        if (rest[0] === 'workspaces' && rest.length > PATH_WITH_ID) {
            const request = {
                workspaceId: rest[1],
                method: req.method ?? 'GET',
                segments: rest.slice(PATH_WITH_ID),
                query: Object.fromEntries(url.searchParams.entries()),
                body: parseObject(await readBody(req)),
            }
            const reply = actions.handle(request) ?? data.handle(request)
            send({ res, status: reply.status, body: reply.body })
            return true
        }
        if (req.method === 'GET' && rest[0] === 'workspaces' && rest.length === PATH_WITH_ID) {
            send({ res, status: StatusCodes.OK, body: { name: rest[1], plan: planOf(rest[1]) } })
            return true
        }
        if (req.method === 'POST' && rest[0] === 'usage' && rest[1] === 'run') {
            const body = parseObject(await readBody(req))
            const result = countRun({ workspaceId: String(body['workspaceId'] ?? ''), runId: String(body['runId'] ?? '') })
            send({ res, status: result.status, body: result.body })
            return true
        }
        if (req.method === 'POST' && rest[0] === 'dev' && rest[1] === 'plan') {
            const body = parseObject(await readBody(req))
            const plan = String(body['plan'] ?? '')
            if (!isPlanId(plan)) {
                send({ res, status: StatusCodes.BAD_REQUEST, body: { error: 'unknown plan' } })
                return true
            }
            workspacePlans.set(String(body['workspaceId'] ?? ''), plan)
            send({ res, status: StatusCodes.OK, body: entitlements(String(body['workspaceId'] ?? '')) })
            return true
        }
        if (req.method === 'POST' && rest[0] === 'dev' && rest[1] === 'records') {
            const body = parseObject(await readBody(req))
            const workspaceId = String(body['workspaceId'] ?? '')
            const projectId = String(body['projectId'] ?? '')
            const entity = String(body['entity'] ?? '')
            const reply = data.handle({ workspaceId, method: 'POST', segments: ['projects', projectId, 'entities', entity, 'records'], query: {}, body: { data: body['data'] } })
            const deliveries = reply.status === StatusCodes.CREATED ? await data.emit({ workspaceId, kind: 'record.created', data: reply.body, projectId, entity }) : []
            send({ res, status: reply.status, body: { record: reply.body, deliveries } })
            return true
        }
        if (req.method === 'GET' && rest[0] === 'dev' && rest[1] === 'emails' && rest.length === DEV_PATH_WITH_ID) {
            send({ res, status: StatusCodes.OK, body: { data: actions.sentEmails().filter((email) => email.workspaceId === rest[2]) } })
            return true
        }
        send({ res, status: StatusCodes.NOT_FOUND, body: { error: 'not found' } })
        return true
    }

    return {
        handle,
        setPlan: ({ workspaceId, plan }) => {
            workspacePlans.set(workspaceId, plan)
        },
        setRunsUsed: ({ workspaceId, used }) => {
            runsByWorkspace.set(usageKey(workspaceId), used)
        },
        runsUsed: (workspaceId) => runsByWorkspace.get(usageKey(workspaceId)) ?? 0,
        data,
        actions,
        agents,
    }
}

function hasToken({ header, token }: { header: string | undefined, token: string }): boolean {
    const expected = Buffer.from(`Bearer ${token}`)
    const given = Buffer.from(header ?? '')
    return given.length === expected.length && timingSafeEqual(given, expected)
}

function usageKey(workspaceId: string): string {
    return `${workspaceId}:${new Date().toISOString().slice(0, MONTH_PREFIX_LENGTH)}`
}

function nextPlan(plan: PlanId): PlanId | null {
    const index = PLAN_ORDER.indexOf(plan)
    return index === PLAN_ORDER.length - 1 ? null : PLAN_ORDER[index + 1]
}

function isPlanId(value: string): value is PlanId {
    return PLAN_ORDER.some((plan) => plan === value)
}

function parseObject(text: string): Record<string, unknown> {
    const parsed: unknown = JSON.parse(text || '{}')
    return typeof parsed === 'object' && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {}
}

function send({ res, status, body }: { res: ServerResponse, status: number, body: unknown }): void {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<string> {
    const chunks: unknown[] = await req.toArray()
    return Buffer.concat(chunks.map((chunk) => Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))).toString('utf8')
}

const INTERNAL_PREFIX = '/api/internal/automations/'
const MAX_CONCURRENT_RUNS = 5
const PATH_WITH_ID = 2
const DEV_PATH_WITH_ID = 3
const MONTH_PREFIX_LENGTH = 7
const PLAN_ORDER: PlanId[] = ['free', 'starter', 'pro', 'business', 'agency']

export const PLAN_IDS: readonly PlanId[] = PLAN_ORDER
const PlanLimits = z.object({
    activeFlows: z.number(),
    runsPerMonth: z.number(),
    agents: z.number(),
    minScheduleMinutes: z.number(),
    retentionDays: z.number(),
    pieceTier: z.enum(['free', 'paid']),
})
type PlanLimits = z.infer<typeof PlanLimits>
const PlanLimitsTable = z.object({ free: PlanLimits, starter: PlanLimits, pro: PlanLimits, business: PlanLimits, agency: PlanLimits })
const PLAN_LIMITS = PlanLimitsTable.parse(JSON.parse(readFileSync(path.join(__dirname, 'vb-plan-limits.json'), 'utf8')))

export type PlanId = 'free' | 'starter' | 'pro' | 'business' | 'agency'


type AutomationEntitlements = PlanLimits & {
    workspaceId: string
    plan: PlanId
    runsUsed: number
    maxConcurrentRuns: number
    aiTiers: ('fast' | 'smart')[]
}

type CreateVbInternalApiParams = {
    token: string
    plans: Record<string, PlanId>
    defaultPlan?: PlanId
    postToolCall?: (params: { url: string, body: string, headers: Record<string, string> }) => Promise<{ status: number, body: unknown }>
}

export type VbInternalApi = {
    handle(params: { req: IncomingMessage, res: ServerResponse }): Promise<boolean>
    setPlan(params: { workspaceId: string, plan: PlanId }): void
    setRunsUsed(params: { workspaceId: string, used: number }): void
    runsUsed(workspaceId: string): number
    data: VbWorkspaceData
    actions: VbWorkspaceActions
    agents: VbAgentService
}
