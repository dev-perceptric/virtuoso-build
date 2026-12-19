import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { ActionBase } from '@activepieces/pieces-framework'
import { safeHttp } from '@activepieces/server-utils'
import { FlowActionType, FlowRunStatus, PieceAction } from '@activepieces/shared'
import { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { actionRunService } from '../../action-run/action-run.service'
import { repoFactory } from '../../core/db/repo-factory'
import { domainHelper } from '../../helper/domain-helper'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { mcpUtils } from '../../mcp/tools/mcp-utils'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { projectRepo } from '../../project/project-service'
import { resumeService } from '../../waitpoints/resume-service'
import { vbEntitlements, vbLimitError } from '../billing/entitlements-client'
import { vbAgentLoop } from './agent-loop'
import { agentTools } from './agent-tools'
import { AgentInput, AgentRunSource, AgentServiceResult, AgentSummary, AgentTool, ToolSpec, VbAgent, VbAgentRun } from './agent-types'
import { VbAgentEntity, VbAgentRunEntity } from './agent.entity'

const agentRepo = repoFactory(VbAgentEntity)
const agentRunRepo = repoFactory(VbAgentRunEntity)
let agentHttp: AxiosInstance | null = null

export const vbAgentRuntime = {
    async runAction({ log, projectId, platformId, step }: RunActionParams): Promise<ToolCallResult> {
        const result = await actionRunService(log).run({ projectId, platformId, step })
        const ok = result.status === FlowRunStatus.SUCCEEDED
        return { ok, output: ok ? result.output : { error: result.errorMessage ?? result.status } }
    },
    async resume({ log, flowRunId, waitpointId, body }: ResumeParams): Promise<void> {
        await resumeService(log).resumeFromWaitpoint({ flowRunId, waitpointId, resumePayload: { body } })
    },
}

export const vbAgentService = (log: FastifyBaseLogger) => ({
    enabled(): boolean {
        return isNil(agentUrl()) || !isNil(internalToken())
    },
    async list({ projectId }: { projectId: string }): Promise<AgentSummary[]> {
        const agents = await agentRepo().find({ where: { projectId }, order: { created: 'DESC' } })
        const lastRuns = await agentRunRepo().createQueryBuilder('run')
            .select(['run.agentId', 'run.status', 'run.created'])
            .distinctOn(['run.agentId'])
            .where('run.projectId = :projectId', { projectId })
            .orderBy('run.agentId')
            .addOrderBy('run.created', 'DESC')
            .getMany()
        const lastRunByAgent = new Map(lastRuns.map((run) => [run.agentId, { status: run.status, created: run.created }]))
        return agents.map((agent) => ({
            ...agent,
            lastRun: lastRunByAgent.get(agent.id) ?? null,
            pieces: [...new Set(agent.tools.map((tool) => tool.pieceName))],
        }))
    },
    async getOrThrow({ id, projectId }: { id: string, projectId: string }): Promise<VbAgent> {
        const agent = await agentRepo().findOneBy({ id, projectId })
        if (isNil(agent)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'agent', entityId: id } })
        }
        return agent
    },
    async create({ projectId, input }: { projectId: string, input: AgentInput }): Promise<VbAgent> {
        await assertAgentsLeft({ projectId, log })
        const agent = { id: apId(), projectId, avatarSeed: apId(), ...input }
        return agentRepo().save(agent)
    },
    async update({ id, projectId, input }: { id: string, projectId: string, input: AgentInput }): Promise<VbAgent> {
        const existing = await this.getOrThrow({ id, projectId })
        return agentRepo().save({ ...existing, ...input })
    },
    async delete({ id, projectId }: { id: string, projectId: string }): Promise<void> {
        await this.getOrThrow({ id, projectId })
        await agentRepo().delete({ id, projectId })
    },
    async listRuns({ agentId, projectId }: { agentId: string, projectId: string }): Promise<VbAgentRun[]> {
        return agentRunRepo().find({ where: { agentId, projectId }, order: { created: 'DESC' }, take: RUN_HISTORY_LIMIT })
    },
    async getRunOrThrow({ id, projectId }: { id: string, projectId: string }): Promise<VbAgentRun> {
        const run = await agentRunRepo().findOneBy({ id, projectId })
        if (isNil(run)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'agent_run', entityId: id } })
        }
        return run
    },
    async startRun({ agentId, projectId, prompt, source, flowRunId, waitpointId }: StartRunParams): Promise<VbAgentRun> {
        const agent = await this.getOrThrow({ id: agentId, projectId })
        const run = {
            id: apId(),
            agentId,
            projectId,
            source,
            flowRunId: flowRunId ?? null,
            waitpointId: waitpointId ?? null,
            prompt,
            status: 'running' as const,
            transcript: [{ type: 'user' as const, text: prompt }],
            output: null,
            error: null,
            toolCalls: 0,
            finished: null,
        }
        await agentRunRepo().save(run)
        dispatch({ agent, runId: run.id, prompt, log }).catch((error: unknown) => {
            log.error({ error, run: { id: run.id } }, '[vbAgentService#startRun] Agent run crashed')
        })
        return this.getRunOrThrow({ id: run.id, projectId })
    },
    async callTool({ runId, tool, input }: { runId: string, tool: string, input: Record<string, unknown> }): Promise<ToolCallResult> {
        const run = await agentRunRepo().findOneBy({ id: runId })
        if (isNil(run) || run.status !== 'running') {
            return { ok: false, output: { error: 'run_not_running' } }
        }
        const agent = await agentRepo().findOneBy({ id: run.agentId, projectId: run.projectId })
        if (isNil(agent)) {
            return { ok: false, output: { error: 'agent_not_found' } }
        }
        const counted = await countToolCall({ runId, projectId: run.projectId, maxSteps: agent.maxSteps })
        if (!counted) {
            return { ok: false, output: { error: 'max_steps_reached' } }
        }
        const platformId = await platformOf(run.projectId)
        const resolved = await resolveTools({ agent, platformId, log })
        const match = resolved.find((entry) => entry.spec.name === tool)
        if (isNil(match)) {
            return { ok: false, output: { error: 'unknown_tool' } }
        }
        const step = pieceStep({ tool: match.tool, action: match.action, input })
        const { data: result, error } = await tryCatch(() => vbAgentRuntime.runAction({ log, projectId: run.projectId, platformId, step }))
        if (!isNil(error) || isNil(result)) {
            log.warn({ error, run: { id: runId }, tool: { name: tool } }, '[vbAgentService#callTool] Tool failed')
            return { ok: false, output: { error: 'tool_failed' } }
        }
        return { ok: result.ok, output: agentTools.censor(result.output) }
    },
    async finishRun({ runId, result }: { runId: string, result: AgentServiceResult }): Promise<void> {
        await finish({ runId, result, log })
    },
    async toolSpecs({ agent, platformId }: { agent: VbAgent, platformId: string }): Promise<ToolSpec[]> {
        const resolved = await resolveTools({ agent, platformId, log })
        return [...resolved.map((entry) => entry.spec), agentTools.finishSpec(agent.outputFields)]
    },
})

export const vbAgentCallback = {
    secret(): string | null {
        return internalToken()
    },
}

async function dispatch({ agent, runId, prompt, log }: { agent: VbAgent, runId: string, prompt: string, log: FastifyBaseLogger }): Promise<void> {
    const platformId = await platformOf(agent.projectId)
    const { data: tools, error: toolsError } = await tryCatch(() => vbAgentService(log).toolSpecs({ agent, platformId }))
    if (!isNil(toolsError) || isNil(tools)) {
        await finish({ runId, result: failed('tool_not_found'), log })
        return
    }
    if (isNil(agentUrl())) {
        const result = await vbAgentLoop.run({
            agent,
            prompt,
            tools,
            platformId,
            log,
            callTool: ({ tool, input }) => vbAgentService(log).callTool({ runId, tool, input }),
        })
        await finish({ runId, result, log })
        return
    }
    const workspaceId = await vbEntitlements(log).workspaceOf(agent.projectId)
    if (isNil(workspaceId)) {
        await finish({ runId, result: failed('vb_not_connected'), log })
        return
    }
    const request = {
        runId,
        workspaceId,
        agent: { id: agent.id, name: agent.name, instructions: agent.instructions, tier: agent.tier, maxSteps: agent.maxSteps, outputFields: agent.outputFields },
        prompt,
        tools,
        callbackUrl: await domainHelper.getPublicApiUrl({ path: 'v1/vb/agents/tool-call' }),
    }
    const { data: response, error } = await tryCatch(() => client().post('/automations/runs', request, { validateStatus: () => true }))
    if (!isNil(error) || isNil(response)) {
        log.warn({ error, run: { id: runId } }, '[vbAgentService#dispatch] Agent service unreachable')
        await finish({ runId, result: failed('agent_unreachable'), log })
        return
    }
    const parsed = AgentServiceResult.safeParse(response.data)
    if (response.status >= BAD_REQUEST || !parsed.success) {
        await finish({ runId, result: failed(errorCodeOf(response.data) ?? 'agent_failed'), log })
        return
    }
    await finish({ runId, result: parsed.data, log })
}

async function finish({ runId, result, log }: { runId: string, result: AgentServiceResult, log: FastifyBaseLogger }): Promise<void> {
    const run = await agentRunRepo().findOneBy({ id: runId })
    if (isNil(run) || run.status !== 'running') {
        return
    }
    const claimed: unknown = await agentRunRepo().query(
        'UPDATE "vb_agent_run" SET "status" = $1, "transcript" = $2, "output" = $3, "error" = $4, "finished" = $5, "updated" = now() WHERE "id" = $6 AND "projectId" = $7 AND "status" = \'running\' RETURNING "id"',
        [result.status, JSON.stringify([...run.transcript, ...result.transcript]), JSON.stringify(result.output ?? null), result.error ?? null, dayjs().toISOString(), runId, run.projectId],
    )
    if (!updatedOneRow(claimed)) {
        return
    }
    if (isNil(run.flowRunId) || isNil(run.waitpointId)) {
        return
    }
    const { error } = await tryCatch(() => vbAgentRuntime.resume({
        log,
        flowRunId: run.flowRunId ?? '',
        waitpointId: run.waitpointId ?? '',
        body: { status: result.status, output: result.output ?? null, error: result.error ?? null, runId },
    }))
    if (!isNil(error)) {
        log.error({ error, run: { id: runId }, flowRun: { id: run.flowRunId } }, '[vbAgentService#finish] Could not resume the flow')
    }
}

function updatedOneRow(result: unknown): boolean {
    if (!Array.isArray(result)) {
        return false
    }
    const rows: unknown = result[0]
    return Array.isArray(rows) ? rows.length === 1 : result.length === 1
}

async function resolveTools({ agent, platformId, log }: { agent: VbAgent, platformId: string, log: FastifyBaseLogger }): Promise<ResolvedTool[]> {
    return Promise.all(agent.tools.map(async (tool) => {
        const piece = await pieceMetadataService(log).getOrThrow({ name: tool.pieceName, version: tool.pieceVersion, platformId })
        const action = piece.actions[tool.actionName]
        if (isNil(action)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'piece_action', entityId: `${tool.pieceName}/${tool.actionName}` } })
        }
        return { tool, action, spec: agentTools.buildSpec({ tool, action }) }
    }))
}

function pieceStep({ tool, action, input }: { tool: AgentTool, action: ActionBase, input: Record<string, unknown> }): PieceAction {
    return {
        type: FlowActionType.PIECE,
        name: STEP_NAME,
        displayName: action.displayName,
        valid: true,
        lastUpdatedDate: dayjs().toISOString(),
        settings: {
            pieceName: tool.pieceName,
            pieceVersion: tool.pieceVersion,
            actionName: tool.actionName,
            input: agentTools.mergeInput({ tool, action, input }),
            propertySettings: {},
            errorHandlingOptions: mcpUtils.buildErrorHandlingOptions({}),
        },
    }
}

async function countToolCall({ runId, projectId, maxSteps }: { runId: string, projectId: string, maxSteps: number }): Promise<boolean> {
    const result: unknown = await agentRunRepo().query(
        'UPDATE "vb_agent_run" SET "toolCalls" = "toolCalls" + 1 WHERE "id" = $1 AND "projectId" = $2 AND "status" = \'running\' AND "toolCalls" < $3 RETURNING "id"',
        [runId, projectId, maxSteps],
    )
    return updatedOneRow(result)
}

async function assertAgentsLeft({ projectId, log }: { projectId: string, log: FastifyBaseLogger }): Promise<void> {
    const entitlements = await vbEntitlements(log).forProject(projectId)
    if (isNil(entitlements)) {
        return
    }
    const count = await agentRepo().countBy({ projectId })
    if (count < entitlements.agents) {
        return
    }
    throw vbLimitError({
        limitCode: 'automation_agent_limit',
        entitlements,
        limit: entitlements.agents,
        usage: count,
        message: `Your plan allows ${entitlements.agents} agents`,
    })
}

async function platformOf(projectId: string): Promise<string> {
    const project = await projectRepo().findOneByOrFail({ id: projectId })
    return project.platformId
}

function failed(code: string): AgentServiceResult {
    return { status: 'failed', transcript: [], output: null, error: code }
}

function errorCodeOf(data: unknown): string | null {
    if (typeof data !== 'object' || data === null || !('code' in data)) {
        return null
    }
    return typeof data.code === 'string' ? data.code : null
}

function client(): AxiosInstance {
    agentHttp ??= safeHttp.createAxios({
        baseURL: agentUrl() ?? undefined,
        timeout: AGENT_RUN_TIMEOUT_MS,
        headers: { Authorization: `Bearer ${internalToken() ?? ''}` },
    })
    return agentHttp
}

function agentUrl(): string | null {
    const url = system.get(AppSystemProp.VB_AGENT_URL)
    if (isNil(url) || url.length === 0) {
        return null
    }
    return url.endsWith('/') ? url.slice(0, -1) : url
}

function internalToken(): string | null {
    const token = system.get(AppSystemProp.VB_INTERNAL_TOKEN)
    return isNil(token) || token.length === 0 ? null : token
}

const RUN_HISTORY_LIMIT = 50
const AGENT_RUN_TIMEOUT_MS = 15 * 60 * 1000
const BAD_REQUEST = 400
const STEP_NAME = 'step_1'

type ResolvedTool = {
    tool: AgentTool
    action: ActionBase
    spec: ToolSpec
}

type ToolCallResult = {
    ok: boolean
    output: unknown
}

type RunActionParams = {
    log: FastifyBaseLogger
    projectId: string
    platformId: string
    step: PieceAction
}

type ResumeParams = {
    log: FastifyBaseLogger
    flowRunId: string
    waitpointId: string
    body: Record<string, unknown>
}

type StartRunParams = {
    agentId: string
    projectId: string
    prompt: string
    source: AgentRunSource
    flowRunId?: string
    waitpointId?: string
}
