import { ActivepiecesError, apId, connectionTemplate, ErrorCode, isNil, sanitizeObjectForPostgresql, tryCatch } from '@activepieces/core-utils'
import { ActionBase } from '@activepieces/pieces-framework'
import { safeHttp } from '@activepieces/server-utils'
import { DefaultProjectRole, FlowActionType, FlowRunStatus, PieceAction } from '@activepieces/shared'
import { ModelMessage, modelMessageSchema } from 'ai'
import { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { actionRunService } from '../../action-run/action-run.service'
import { repoFactory } from '../../core/db/repo-factory'
import { domainHelper } from '../../helper/domain-helper'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { mcpUtils } from '../../mcp/tools/mcp-utils'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { projectRepo } from '../../project/project-service'
import { resumeService } from '../../waitpoints/resume-service'
import { vbActingUser } from '../access/acting-user'
import { vbConnectionAccess } from '../access/connection-access'
import { approvalRules } from '../approvals/approval-rules'
import { VbApproval } from '../approvals/approval-types'
import { vbApprovalService } from '../approvals/approval.service'
import { vbSafeActions } from '../approvals/safe-actions'
import { vbEntitlements, vbLimitError } from '../billing/entitlements-client'
import { projectMemberService } from '../ce/project-members'
import { returnedRows } from '../db/returned-rows'
import { FIND_TOOL, LIBRARY_TOOL_SPECS, OPEN_TOOL, vbLibraryTools } from '../library/library-tools'
import { vbSlackQueue } from '../slack/slack-queue'
import { AgentLoopResult, vbAgentLoop } from './agent-loop'
import { agentTools } from './agent-tools'
import { AgentInput, AgentRunSource, AgentServiceResult, AgentSummary, AgentTool, ToolCallResult, ToolSpec, VbAgent, VbAgentRun } from './agent-types'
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
    async listRuns({ agentId, projectId, userId }: { agentId: string, projectId: string, userId: string }): Promise<VbAgentRun[]> {
        const seesAll = await isProjectAdmin({ projectId, userId, log })
        const where = seesAll
            ? [{ agentId, projectId }]
            : [{ agentId, projectId, startedByUserId: userId }, { agentId, projectId, source: 'flow' as const }]
        return agentRunRepo().find({ where, order: { created: 'DESC' }, take: RUN_HISTORY_LIMIT })
    },
    async getRunForUserOrThrow({ id, projectId, userId }: { id: string, projectId: string, userId: string }): Promise<VbAgentRun> {
        const run = await this.getRunOrThrow({ id, projectId })
        if (run.source === 'flow' || run.startedByUserId === userId || await isProjectAdmin({ projectId, userId, log })) {
            return run
        }
        throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'agent_run', entityId: id } })
    },
    async getRunOrThrow({ id, projectId }: { id: string, projectId: string }): Promise<VbAgentRun> {
        const run = await agentRunRepo().findOneBy({ id, projectId })
        if (isNil(run)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'agent_run', entityId: id } })
        }
        return run
    },
    async startRun({ agentId, projectId, prompt, source, userId, flowRunId, waitpointId }: StartRunParams): Promise<VbAgentRun> {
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
            startedByUserId: userId,
        }
        await agentRunRepo().save(run)
        const saved = await this.getRunOrThrow({ id: run.id, projectId })
        dispatch({ agent, run: saved, messages: [{ role: 'user', content: prompt }], log }).catch((error: unknown) => {
            log.error({ error, run: { id: run.id } }, '[vbAgentService#startRun] Agent run crashed')
        })
        return saved
    },
    async resumeWhenAnswered({ runId, projectId }: { runId: string, projectId: string }): Promise<void> {
        const claimed: unknown = await agentRunRepo().query(RESUME_RUN_SQL, [runId, projectId])
        if (returnedRows.count(claimed) !== 1) {
            return
        }
        const run = await agentRunRepo().findOneByOrFail({ id: runId, projectId })
        const agent = await agentRepo().findOneByOrFail({ id: run.agentId, projectId })
        const messages = z.array(modelMessageSchema).safeParse(run.state)
        if (!messages.success) {
            await finish({ runId, result: failed('agent_failed'), log })
            return
        }
        const approvals = await vbApprovalService(log).listByRun({ projectId, runId })
        dispatch({ agent, run, messages: withAnswers({ messages: messages.data, approvals }), log }).catch((error: unknown) => {
            log.error({ error, run: { id: runId } }, '[vbAgentService#resumeWhenAnswered] Agent run crashed')
        })
    },
    async resumeForgotten(): Promise<void> {
        const rows: { id: string, projectId: string }[] = await agentRunRepo().query(FORGOTTEN_RUNS_SQL)
        await Promise.all(rows.map((row) => this.resumeWhenAnswered({ runId: row.id, projectId: row.projectId })))
    },
    async failInterrupted(): Promise<void> {
        const rows: unknown = await agentRunRepo().query(`SELECT "id" FROM "vb_agent_run" WHERE "status" = 'running' AND "updated" < now() - interval '${INTERRUPTED_AFTER_MINUTES} minutes' LIMIT 100`)
        await Promise.all(returnedRows.ids(rows).map((runId) => finish({ runId, result: failed('interrupted'), log })))
    },
    async callTool({ runId, tool, input, toolCallId }: CallToolParams): Promise<ToolCallResult> {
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
        if ((tool === FIND_TOOL || tool === OPEN_TOOL) && await searchesLibrary({ agent, platformId, log })) {
            return vbLibraryTools.callForAgent({ tool, input, reader: { platformId, projectId: run.projectId }, log })
        }
        const resolved = await resolveTools({ agent, platformId, log })
        const match = resolved.find((entry) => entry.spec.name === tool)
        if (isNil(match)) {
            return { ok: false, output: { error: 'unknown_tool' } }
        }
        if (approvalRules.hasTemplate(input)) {
            return { ok: false, output: { error: 'templates_not_allowed' } }
        }
        const step = pieceStep({ tool: match.tool, action: match.action, input })
        return vbActingUser.run({ userId: run.startedByUserId, fn: () => runOrAsk({ agent, run, match, step, platformId, tool, toolCallId, log }) })
    },
    async finishRun({ runId, result }: { runId: string, result: AgentServiceResult }): Promise<void> {
        await finish({ runId, result, log })
    },
    async toolSpecs({ agent, platformId }: { agent: VbAgent, platformId: string }): Promise<ToolSpec[]> {
        const [resolved, withLibrary] = await Promise.all([resolveTools({ agent, platformId, log }), searchesLibrary({ agent, platformId, log })])
        const library = withLibrary ? LIBRARY_TOOL_SPECS.map(({ schema: _schema, ...spec }) => spec) : []
        return [...library, ...resolved.map((entry) => entry.spec), agentTools.finishSpec(agent.outputFields)]
    },
})
export const vbAgentCallback = {
    secret(): string | null {
        return internalToken()
    },
}

async function runOrAsk({ agent, run, match, step, platformId, tool, toolCallId, log }: RunOrAskParams): Promise<ToolCallResult> {
    if (run.source !== 'flow' && approvalRules.hidesLogin(step.settings.input)) {
        return { ok: false, output: { error: 'login_in_input_not_allowed' } }
    }
    const connection = await vbConnectionAccess.describe({ externalId: connectionTemplate.unwrapExternalId(match.tool.fixed['auth']), projectId: run.projectId, platformId })
    if (connection.isMissing) {
        return { ok: false, output: { error: 'connection_not_available' } }
    }
    const decision = approvalRules.decide({
        enabled: vbSafeActions.enabledFor(platformId),
        action: match.action,
        rule: match.tool.rule,
        source: run.source === 'flow' ? 'flow' : 'agent',
        usesPrivateLogin: connection.isPrivate,
    })
    if (decision === 'off') {
        return { ok: false, output: { error: 'tool_is_off' } }
    }
    if (decision === 'ask' && isNil(toolCallId)) {
        return { ok: false, output: { error: 'needs_approval' } }
    }
    if (decision === 'ask') {
        const approval = await vbApprovalService(log).request({
            projectId: run.projectId,
            userId: run.startedByUserId,
            source: run.source === 'flow' ? 'flow' : 'agent',
            agentRunId: run.id,
            agentName: agent.name,
            toolCallId,
            title: match.action.displayName,
            pieceName: match.tool.pieceName,
            connectionName: connection.name,
            classification: match.action.classification,
            details: approvalRules.details({ input: step.settings.input, props: match.action.props }),
            payload: { type: 'piece', step },
        })
        return { ok: true, output: { status: 'waiting_for_approval' }, waitingFor: approval.id }
    }
    const { data: result, error } = await tryCatch(() => vbAgentRuntime.runAction({ log, projectId: run.projectId, platformId, step }))
    if (!isNil(error) || isNil(result)) {
        log.warn({ error, run: { id: run.id }, tool: { name: tool } }, '[vbAgentService#callTool] Tool failed')
        return { ok: false, output: { error: 'tool_failed' } }
    }
    return { ok: result.ok, output: agentTools.censor(result.output) }
}

async function searchesLibrary({ agent, platformId, log }: { agent: VbAgent, platformId: string, log: FastifyBaseLogger }): Promise<boolean> {
    return agent.searchesLibrary && await vbLibraryTools.isUsable({ reader: { platformId, projectId: agent.projectId }, log })
}

async function isProjectAdmin({ projectId, userId, log }: { projectId: string, userId: string, log: FastifyBaseLogger }): Promise<boolean> {
    const role = await projectMemberService(log).getRole({ projectId, userId })
    return role?.name === DefaultProjectRole.ADMIN
}

async function dispatch({ agent, run, messages, log }: DispatchParams): Promise<void> {
    const heartbeat = setInterval(() => {
        beat(run).catch((error: unknown) => log.warn({ error, run: { id: run.id } }, '[vbAgentService#dispatch] Could not save the heartbeat'))
    }, HEARTBEAT_MS)
    const { error } = await tryCatch(() => vbActingUser.run({ userId: run.startedByUserId, fn: () => work({ agent, run, messages, log }) }))
    clearInterval(heartbeat)
    if (!isNil(error)) {
        log.error({ error, run: { id: run.id } }, '[vbAgentService#dispatch] Agent run crashed')
        await finish({ runId: run.id, result: failed('agent_failed'), log })
    }
}

async function work({ agent, run, messages, log }: DispatchParams): Promise<void> {
    const runId = run.id
    const platformId = await platformOf(agent.projectId)
    const { data: tools, error: toolsError } = await tryCatch(() => vbAgentService(log).toolSpecs({ agent, platformId }))
    if (!isNil(toolsError) || isNil(tools)) {
        await finish({ runId, result: failed('tool_not_found'), log })
        return
    }
    if (isNil(agentUrl())) {
        const result = await vbAgentLoop.run({
            agent,
            messages,
            tools,
            platformId,
            log,
            callTool: ({ tool, input, toolCallId }) => vbAgentService(log).callTool({ runId, tool, input, toolCallId }),
        })
        if (result.status === 'waiting') {
            await pause({ run, result, log })
            return
        }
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
        prompt: run.prompt,
        tools,
        callbackUrl: await domainHelper.getPublicApiUrl({ path: 'v1/vb/agents/tool-call' }),
    }
    const { data: response, error } = await tryCatch(() => client().post('/automations/runs', request, { validateStatus: () => true }))
    if (!isNil(error) || isNil(response)) {
        log.warn({ error, run: { id: runId } }, '[vbAgentService#work] Agent service unreachable')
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

async function pause({ run, result, log }: { run: VbAgentRun, result: Extract<AgentLoopResult, { status: 'waiting' }>, log: FastifyBaseLogger }): Promise<void> {
    await agentRunRepo().query(
        'UPDATE "vb_agent_run" SET "status" = \'waiting\', "transcript" = "transcript" || $1::jsonb, "state" = $2, "updated" = now() WHERE "id" = $3 AND "projectId" = $4 AND "status" = \'running\'',
        [JSON.stringify(sanitizeObjectForPostgresql(result.transcript)), JSON.stringify(sanitizeObjectForPostgresql(result.messages)), run.id, run.projectId],
    )
    await tellSlack({ run, log })
    await vbAgentService(log).resumeWhenAnswered({ runId: run.id, projectId: run.projectId })
}

async function tellSlack({ run, log }: { run: VbAgentRun, log: FastifyBaseLogger }): Promise<void> {
    const approvals = run.source === 'chat' ? await vbApprovalService(log).listByRun({ projectId: run.projectId, runId: run.id }) : []
    if (approvals.some((approval) => !isNil(approval.slackThreadId))) {
        await vbSlackQueue(log).tell({ type: 'run', runId: run.id, projectId: run.projectId })
    }
}

function withAnswers({ messages, approvals }: { messages: ModelMessage[], approvals: VbApproval[] }): ModelMessage[] {
    const byCall = new Map(approvals.map((approval) => [approval.toolCallId, approval]))
    return messages.map((message) => message.role !== 'tool' ? message : {
        ...message,
        content: message.content.map((part) => {
            const approval = part.type === 'tool-result' ? byCall.get(part.toolCallId) : undefined
            return isNil(approval) || part.type !== 'tool-result' ? part : { ...part, output: { type: 'text' as const, value: answerText(approval) } }
        }),
    })
}

function answerText(approval: VbApproval): string {
    switch (approval.status) {
        case 'done':
            return JSON.stringify({ approved: true, result: approval.result })
        case 'declined':
            return JSON.stringify({ approved: false, message: 'The person said no. This was not done. Do not try it again.' })
        case 'expired':
            return JSON.stringify({ approved: false, message: 'Nobody answered within 24 hours. This was not done.' })
        default:
            return JSON.stringify({ approved: true, failed: true, result: approval.result })
    }
}

async function beat(run: VbAgentRun): Promise<void> {
    await agentRunRepo().query('UPDATE "vb_agent_run" SET "updated" = now() WHERE "id" = $1 AND "projectId" = $2 AND "status" = \'running\'', [run.id, run.projectId])
}

async function finish({ runId, result, log }: { runId: string, result: AgentServiceResult, log: FastifyBaseLogger }): Promise<void> {
    const run = await agentRunRepo().findOneBy({ id: runId })
    if (isNil(run) || run.status !== 'running') {
        return
    }
    const claimed: unknown = await agentRunRepo().query(
        'UPDATE "vb_agent_run" SET "status" = $1, "transcript" = $2, "output" = $3, "error" = $4, "finished" = $5, "state" = NULL, "updated" = now() WHERE "id" = $6 AND "projectId" = $7 AND "status" = \'running\' RETURNING "id"',
        [result.status, JSON.stringify([...run.transcript, ...result.transcript]), JSON.stringify(result.output ?? null), result.error ?? null, dayjs().toISOString(), runId, run.projectId],
    )
    if (returnedRows.count(claimed) !== 1) {
        return
    }
    await tellSlack({ run, log })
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

async function resolveTools({ agent, platformId, log }: { agent: VbAgent, platformId: string, log: FastifyBaseLogger }): Promise<ResolvedTool[]> {
    return Promise.all(agent.tools.filter((tool) => tool.rule !== 'off').map(async (tool) => {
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
    return returnedRows.count(result) === 1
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
const HEARTBEAT_MS = 30_000
const INTERRUPTED_AFTER_MINUTES = 5
const FORGOTTEN_RUNS_SQL = `
    SELECT "run"."id", "run"."projectId" FROM "vb_agent_run" "run"
    WHERE "run"."status" = 'waiting' AND "run"."updated" < now() - interval '1 minute'
    AND NOT EXISTS (SELECT 1 FROM "vb_approval" "open" WHERE "open"."agentRunId" = "run"."id" AND "open"."projectId" = "run"."projectId" AND "open"."status" IN ('pending', 'running'))
    LIMIT 100
`
const RESUME_RUN_SQL = `
    UPDATE "vb_agent_run" SET "status" = 'running', "updated" = now()
    WHERE "id" = $1 AND "projectId" = $2 AND "status" = 'waiting'
    AND NOT EXISTS (SELECT 1 FROM "vb_approval" WHERE "agentRunId" = $1 AND "projectId" = $2 AND "status" IN ('pending', 'running'))
    RETURNING "id"
`
const AGENT_RUN_TIMEOUT_MS = 15 * 60 * 1000
const BAD_REQUEST = 400
const STEP_NAME = 'step_1'

type ResolvedTool = {
    tool: AgentTool
    action: ActionBase
    spec: ToolSpec
}

type CallToolParams = {
    runId: string
    tool: string
    input: Record<string, unknown>
    toolCallId?: string
}

type RunOrAskParams = {
    agent: VbAgent
    run: VbAgentRun
    match: ResolvedTool
    step: PieceAction
    platformId: string
    tool: string
    toolCallId: string | undefined
    log: FastifyBaseLogger
}

type DispatchParams = {
    agent: VbAgent
    run: VbAgentRun
    messages: ModelMessage[]
    log: FastifyBaseLogger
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
    userId: string | null
    flowRunId?: string
    waitpointId?: string
}
