import { connectionTemplate, isNil, omit, tryCatch } from '@activepieces/core-utils'
import { McpToolDefinition, McpToolResult } from '@activepieces/shared'
import { createMCPClient, MCPClient } from '@ai-sdk/mcp'
import { Tool, tool, ToolSet } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { encryptUtils } from '../../helper/encryption'
import { resolvePermissionChecker } from '../../mcp/mcp-permissions'
import { mcpServerService } from '../../mcp/mcp-service'
import { inAppChatTools } from '../../mcp/tools'
import { runActionInput } from '../../mcp/tools/ap-run-action'
import { executePieceActionRun } from '../../mcp/tools/flow-run-utils'
import { vbActingUser } from '../access/acting-user'
import { vbConnectionAccess } from '../access/connection-access'
import { AgentSummary, ToolCallResult } from '../agents/agent-types'
import { vbAgentService } from '../agents/agent.service'
import { approvalRules } from '../approvals/approval-rules'
import { RequestApprovalParams, vbApprovalService } from '../approvals/approval.service'
import { vbSafeActions } from '../approvals/safe-actions'
import { FIND_TOOL, LIBRARY_CHAT_NOTE, LIBRARY_TOOL_SPECS, LibraryTurn, vbLibraryTools } from '../library/library-tools'
import { LibraryCitation } from '../library/library-types'
import { vbSlackSearch } from '../slack/slack-search'
import { vbChatCardTools } from './chat-card-tools'
import { CitationBook, vbChatCitations } from './chat-citations'
import { vbChatFiles } from './chat-files'
import { ChatPlace, vbChatPlace } from './chat-place'
import { ChatCard, ChatToolCall } from './chat-types'
import { VbChatMcpServerEntity, VbChatMcpServerRow } from './chat.entity'
import { safeFetch } from './safe-fetch'

const mcpServerRepo = repoFactory(VbChatMcpServerEntity)

export const vbChatTools = {
    async forTurn({ projectId, platformId, userId, conversationId, turnId, place, log }: ForTurnParams): Promise<ChatToolBox> {
        const calls: ChatToolCall[] = []
        const approvals: string[] = []
        const record = (call: ChatToolCall): void => {
            calls.push(call)
        }
        const cards = place.type === 'app' && !isNil(conversationId) ? vbChatCardTools.forTurn({ projectId, platformId, log, record }) : null
        const params: ToolParams = {
            projectId,
            platformId,
            userId,
            loginUserId: vbChatPlace.loginUser({ place, userId }),
            log,
            asks: vbSafeActions.enabledFor(platformId),
            record,
            canBuild: !isNil(cards),
            afterTool: async (call) => cards?.afterTool(call),
            ask: async (request) => {
                const approval = await vbApprovalService(log).request({ ...request, projectId, userId, source: 'chat', conversationId, turnId, slackThreadId: place.type === 'slack' ? place.threadId : null })
                approvals.push(approval.id)
                return WAITING_RESULT
            },
            showApprovals: async (approvalIds) => {
                approvals.push(...approvalIds)
                if (place.type === 'slack' && approvalIds.length > 0) {
                    await vbApprovalService(log).showInSlack({ ids: approvalIds, projectId, threadId: place.threadId })
                }
            },
        }
        const builtIn = await builtInTools(params)
        const agents = agentTools(params)
        const outside = await outsideTools(params)
        const book = vbChatCitations.book()
        const library = await libraryTools({ ...params, book })
        const slack = isNil(conversationId) ? null : await vbSlackSearch.forTurn({ platformId, userId, onlyPublic: !place.isPrivate, book, record: params.record, log })
        const files = isNil(conversationId) || !place.isPrivate ? null : await vbChatFiles(log).toolFor({ conversationId, record: params.record })
        return {
            tools: { ...outside.tools, ...builtIn, ...agents, ...library?.tools, ...slack?.tools, ...files?.tools, ...cards?.tools },
            notes: [...(isNil(cards) ? [] : [vbChatCardTools.note]), ...(isNil(library) ? [] : [LIBRARY_CHAT_NOTE]), ...(isNil(slack) ? [] : [slack.note]), ...(isNil(files) ? [] : [files.note])],
            citationsIn: book.citationsIn,
            foundNothing: () => library?.turn.foundNothing() ?? false,
            calls: () => [...calls],
            approvals: () => [...approvals],
            cards: () => cards?.cards() ?? [],
            close: outside.close,
        }
    },
    async runBuiltIn({ projectId, userId, tool: name, input, log }: { projectId: string, userId: string, tool: string, input: Record<string, unknown>, log: FastifyBaseLogger }): Promise<ToolCallResult> {
        const definitions = await allowedDefinitions({ projectId, userId, loginUserId: userId, log })
        const definition = definitions.find((candidate) => candidate.title === name)
        if (isNil(definition)) {
            return { ok: false, output: { error: 'tool_is_off' } }
        }
        const result = await definition.execute(input)
        return { ok: result.isError !== true, output: textOf(result) }
    },
    async runOutside({ projectId, serverId, tool: name, input, log }: { projectId: string, serverId: string, tool: string, input: Record<string, unknown>, log: FastifyBaseLogger }): Promise<ToolCallResult> {
        const server = await mcpServerRepo().findOneBy({ id: serverId, projectId })
        const client = isNil(server) ? null : await connect({ server, log })
        if (isNil(client)) {
            return { ok: false, output: { error: 'outside_tool_unreachable' } }
        }
        const { data, error } = await tryCatch(async () => {
            const tools = await client.tools()
            if (isNil(tools[name]?.execute)) {
                throw new Error('unknown_tool')
            }
            return tools[name].execute(input, { toolCallId: serverId, messages: [], context: undefined })
        })
        await client.close().catch(() => undefined)
        return isNil(error) ? { ok: true, output: data } : { ok: false, output: { error: 'tool_failed' } }
    },
}

async function allowedDefinitions({ projectId, userId, loginUserId, canBuild, log }: { projectId: string, userId: string, loginUserId: string | null, canBuild?: boolean, log: FastifyBaseLogger }): Promise<McpToolDefinition[]> {
    const server = await mcpServerService(log).getByProjectId(projectId)
    const checker = await resolvePermissionChecker({ userId, projectId, log })
    return inAppChatTools({ ...server, projectId }, userId, log, loginUserId)
        .filter((definition) => (CHAT_TOOL_NAMES.includes(definition.title) || (canBuild === true && vbChatCardTools.buildingTools.includes(definition.title))) && !(server.disabledTools ?? []).includes(definition.title))
        .map((definition) => ({
            ...definition,
            execute: checker.wrapExecute({
                execute: definition.execute,
                permission: definition.permission,
                toolTitle: definition.title,
            }),
        }))
}

async function builtInTools(params: ToolParams): Promise<ToolSet> {
    const definitions = await allowedDefinitions(params)
    const checker = await resolvePermissionChecker({ userId: params.userId, projectId: params.projectId, log: params.log })
    return Object.fromEntries(definitions.map((definition) => [definition.title, tool({
        description: definition.description,
        inputSchema: z.object(definition.inputSchema),
        execute: async (input: Record<string, unknown>) => {
            const { data, error } = await tryCatch(() => {
                if (definition.title === RUN_ACTION_TOOL) {
                    const execute = checker.wrapExecute({ execute: (args) => runPieceAction({ args, params }), permission: definition.permission, toolTitle: definition.title })
                    return execute(input)
                }
                if (params.asks && definition.title in TOOLS_THAT_ASK) {
                    return params.ask({
                        title: TOOLS_THAT_ASK[definition.title],
                        details: approvalRules.details({ input, props: {} }),
                        payload: { type: 'chat_tool', tool: definition.title, input },
                    })
                }
                return definition.execute(input)
            })
            const waiting = data === WAITING_RESULT
            if (!waiting) {
                params.record({ tool: definition.title, ok: isNil(error) && !isNil(data) && data.isError !== true })
            }
            if (!isNil(data) && !waiting) {
                await params.afterTool({ name: definition.title, input, result: data })
            }
            return isNil(data) ? { error: 'tool_failed' } : textOf(data)
        },
    })]))
}

async function runPieceAction({ args, params }: { args: Record<string, unknown>, params: ToolParams }): Promise<McpToolResult> {
    const { pieceName, actionName, input, connectionExternalId } = runActionInput.parse(args)
    if (approvalRules.hasTemplate(omit(input ?? {}, ['auth']))) {
        return { content: [{ type: 'text', text: 'Inputs cannot contain {{ }} templates or formulas. Pass the plain values.' }], isError: true }
    }
    return vbActingUser.run({
        userId: params.loginUserId,
        fn: () => executePieceActionRun({
            projectId: params.projectId,
            pieceName,
            actionName,
            input,
            connectionExternalId,
            log: params.log,
            beforeRun: async ({ step, action }) => {
                const externalId = connectionTemplate.unwrapExternalId(step.settings.input['auth'])
                const connection = await vbConnectionAccess.describe({ externalId, projectId: params.projectId, platformId: params.platformId })
                if (connection.isMissing) {
                    return { content: [{ type: 'text', text: 'This connection does not exist, or it is private to someone else.' }], isError: true }
                }
                const decision = approvalRules.decide({ enabled: params.asks, action, rule: undefined, source: 'chat', usesPrivateLogin: connection.isPrivate })
                if (decision !== 'ask') {
                    return null
                }
                return params.ask({
                    title: action.displayName,
                    pieceName: step.settings.pieceName,
                    connectionName: connection.name,
                    classification: action.classification,
                    details: approvalRules.details({ input: step.settings.input, props: action.props }),
                    payload: { type: 'piece', step },
                })
            },
        }),
    })
}

function agentTools({ projectId, platformId, userId, loginUserId, log, record, showApprovals }: ToolParams): ToolSet {
    return {
        vb_list_agents: tool({
            description: 'List the saved agents in this project. Each agent is set up for one job and has its own tools.',
            inputSchema: z.object({}),
            execute: async () => {
                const agents = await usableAgents({ projectId, platformId, loginUserId, log })
                record({ tool: 'vb_list_agents', ok: true })
                return agents.map((agent) => ({ id: agent.id, name: agent.name, description: agent.description, apps: agent.pieces }))
            },
        }),
        vb_run_agent: tool({
            description: 'Hand a task to one of the saved agents and wait for its result. Use vb_list_agents first to find the agent id.',
            inputSchema: z.object({ agentId: z.string(), task: z.string().min(1) }),
            execute: async ({ agentId, task }: { agentId: string, task: string }) => {
                const { data, error } = await tryCatch(async () => {
                    const agents = await usableAgents({ projectId, platformId, loginUserId, log })
                    if (!agents.some((agent) => agent.id === agentId)) {
                        throw new Error('unknown_agent')
                    }
                    return runAgentAndWait({ agentId, task, projectId, userId, log })
                })
                const ok = isNil(error) && (data?.status === 'succeeded' || data?.status === 'waiting')
                record({ tool: 'vb_run_agent', ok })
                if (isNil(data)) {
                    return { error: 'agent_failed' }
                }
                await showApprovals(data.approvalIds)
                return { status: data.status, output: data.output, error: data.error, ...(data.status === 'waiting' ? { note: AGENT_WAITING_NOTE } : {}) }
            },
        }),
    }
}

async function usableAgents({ projectId, platformId, loginUserId, log }: { projectId: string, platformId: string, loginUserId: string | null, log: FastifyBaseLogger }): Promise<AgentSummary[]> {
    const agents = await vbAgentService(log).list({ projectId })
    if (!isNil(loginUserId)) {
        return agents
    }
    const checked = await Promise.all(agents.map(async (agent) => {
        const logins = await vbActingUser.run({ userId: null, fn: () => Promise.all(agent.tools.map((agentTool) => vbConnectionAccess.describe({ externalId: connectionTemplate.unwrapExternalId(agentTool.fixed['auth']), projectId, platformId }))) })
        return logins.some((login) => login.isMissing) ? [] : [agent]
    }))
    return checked.flat()
}

async function libraryTools({ projectId, platformId, book, log, record }: ToolParams & { book: CitationBook }): Promise<{ tools: ToolSet, turn: LibraryTurn } | null> {
    const reader = { projectId, platformId }
    if (!await vbLibraryTools.isUsable({ reader, log })) {
        return null
    }
    const turn = vbLibraryTools.forTurn({ reader, book, log })
    const tools = LIBRARY_TOOL_SPECS.map((spec): [string, Tool] => [spec.name, tool({
        description: spec.description,
        inputSchema: spec.schema,
        execute: async (input: unknown) => {
            const { data, error } = await tryCatch(() => spec.name === FIND_TOOL ? turn.find(input) : turn.open(input))
            if (!isNil(error)) {
                log.warn({ error, project: { id: projectId } }, '[vbChatTools#libraryTools] Knowledge could not be searched')
            }
            record({ tool: spec.name, ok: isNil(error) })
            return data ?? { error: 'tool_failed' }
        },
    })])
    return { tools: Object.fromEntries(tools), turn }
}

async function runAgentAndWait({ agentId, task, projectId, userId, log }: { agentId: string, task: string, projectId: string, userId: string, log: FastifyBaseLogger }): Promise<AgentOutcome> {
    const service = vbAgentService(log)
    const started = await service.startRun({ agentId, projectId, prompt: task, source: 'chat', userId })
    for (let attempt = 0; attempt < AGENT_POLL_ATTEMPTS; attempt++) {
        const run = await service.getRunOrThrow({ id: started.id, projectId })
        if (run.status === 'waiting') {
            const approvals = await vbApprovalService(log).listByRun({ projectId, runId: run.id })
            const approvalIds = approvals.filter((approval) => approval.status === 'pending').map((approval) => approval.id)
            return { status: run.status, output: null, error: null, approvalIds }
        }
        if (run.status !== 'running') {
            return { status: run.status, output: run.output, error: run.error, approvalIds: [] }
        }
        await new Promise((resolve) => setTimeout(resolve, AGENT_POLL_MS))
    }
    return { status: 'running', output: null, error: 'still_running', approvalIds: [] }
}

async function connect({ server, log }: { server: OutsideServer, log: FastifyBaseLogger }): Promise<MCPClient | null> {
    const token = isNil(server.token) ? null : await encryptUtils.decryptString(server.token)
    const { data: client, error } = await tryCatch(() => createMCPClient({
        transport: {
            type: 'http',
            url: server.url,
            headers: isNil(token) ? undefined : { Authorization: `Bearer ${token}` },
            fetch: safeFetch,
        },
    }))
    if (!isNil(error) || isNil(client)) {
        log.warn({ error, project: { id: server.projectId } }, '[vbChatTools#connect] Could not reach an MCP server')
        return null
    }
    return client
}

async function outsideTools({ projectId, log, record, asks, ask }: ToolParams): Promise<{ tools: ToolSet, close: () => Promise<void> }> {
    const servers = await mcpServerRepo().findBy({ projectId })
    const clients = await Promise.all(servers.map(async (server) => ({ server, client: await connect({ server, log }) })))
    const connected = clients.flatMap(({ server, client }) => isNil(client) ? [] : [{ server, client }])
    const toolLists = await Promise.all(connected.map(async ({ server, client }) => {
        const { data: tools } = await tryCatch(() => client.tools())
        const prefix = slug(server.name)
        return Object.entries(tools ?? {}).map(([name, found]): [string, Tool] => [`${prefix}__${name}`.slice(0, MAX_TOOL_NAME), tool({
            description: found.description ?? name,
            inputSchema: found.inputSchema,
            execute: async (input: unknown, options) => {
                if (asks) {
                    const args = isRecord(input) ? input : {}
                    const waiting = await ask({
                        title: name,
                        connectionName: server.name,
                        details: approvalRules.details({ input: args, props: {} }),
                        payload: { type: 'outside_tool', serverId: server.id, tool: name, input: args },
                    })
                    return textOf(waiting)
                }
                const { data, error } = await tryCatch(async () => found.execute?.(input, options))
                record({ tool: `${server.name}: ${name}`, ok: isNil(error) })
                return isNil(error) ? data : { error: 'tool_failed' }
            },
        })])
    }))
    return {
        tools: Object.fromEntries(toolLists.flat()),
        close: async () => {
            await Promise.all(connected.map(({ client }) => client.close().catch(() => undefined)))
        },
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function textOf(result: McpToolResult): string {
    return result.content.map((part) => part.text).join('\n')
}

function slug(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20) || 'mcp'
}

const CHAT_TOOL_NAMES: McpToolDefinition['title'][] = [
    'ap_research_pieces',
    'ap_get_piece_props',
    'ap_resolve_property_options',
    'ap_list_connections',
    'ap_run_action',
    'ap_list_flows',
    'ap_flow_structure',
    'ap_build_flow',
    'ap_validate_flow',
    'ap_list_runs',
    'ap_get_run',
    'ap_list_tables',
    'ap_find_records',
    'ap_insert_records',
    'ap_setup_guide',
]
const AGENT_POLL_MS = 1000
const AGENT_POLL_ATTEMPTS = 300
const MAX_TOOL_NAME = 64

const RUN_ACTION_TOOL = 'ap_run_action'
const TOOLS_THAT_ASK: Record<string, string> = { ap_insert_records: 'Add rows to a table' }
const WAITING_RESULT: McpToolResult = {
    content: [{ type: 'text', text: JSON.stringify({ status: 'waiting_for_approval', message: 'Nothing has happened yet. The person now sees a card with the exact action and decides there. Do not call this again. Say in one short sentence what is waiting for their approval.' }) }],
}
const AGENT_WAITING_NOTE = 'The agent stopped to ask the person for approval. They see the card in this chat. After they answer, the agent carries on by itself. Say so in one short sentence.'

type OutsideServer = VbChatMcpServerRow

type AgentOutcome = {
    status: string
    output: unknown
    error: string | null
    approvalIds: string[]
}

type AskRequest = Pick<RequestApprovalParams, 'title' | 'pieceName' | 'connectionName' | 'classification' | 'details' | 'payload'>

type ToolParams = {
    projectId: string
    platformId: string
    userId: string
    loginUserId: string | null
    asks: boolean
    log: FastifyBaseLogger
    canBuild: boolean
    record: (call: ChatToolCall) => void
    afterTool: (call: { name: string, input: Record<string, unknown>, result: McpToolResult }) => Promise<void>
    ask: (request: AskRequest) => Promise<McpToolResult>
    showApprovals: (approvalIds: string[]) => Promise<void>
}

type ForTurnParams = {
    projectId: string
    platformId: string
    userId: string
    conversationId: string | null
    turnId: string
    place: ChatPlace
    log: FastifyBaseLogger
}

type ChatToolBox = {
    tools: ToolSet
    notes: string[]
    citationsIn: (text: string) => LibraryCitation[]
    foundNothing: () => boolean
    calls: () => ChatToolCall[]
    approvals: () => string[]
    cards: () => ChatCard[]
    close: () => Promise<void>
}
