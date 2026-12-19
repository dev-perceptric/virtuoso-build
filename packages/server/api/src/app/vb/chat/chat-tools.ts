import { isNil, tryCatch } from '@activepieces/core-utils'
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
import { vbAgentService } from '../agents/agent.service'
import { ChatToolCall } from './chat-types'
import { VbChatMcpServerEntity } from './chat.entity'
import { safeFetch } from './safe-fetch'

const mcpServerRepo = repoFactory(VbChatMcpServerEntity)

export const vbChatTools = {
    async forTurn({ projectId, userId, log }: ForTurnParams): Promise<ChatToolBox> {
        const calls: ChatToolCall[] = []
        const record = (call: ChatToolCall): void => {
            calls.push(call)
        }
        const builtIn = await builtInTools({ projectId, userId, log, record })
        const agents = agentTools({ projectId, log, record })
        const outside = await outsideTools({ projectId, log, record })
        return {
            tools: { ...outside.tools, ...builtIn, ...agents },
            calls: () => [...calls],
            close: outside.close,
        }
    },
}

async function builtInTools({ projectId, userId, log, record }: ToolParams & { userId: string }): Promise<ToolSet> {
    const server = await mcpServerService(log).getByProjectId(projectId)
    const checker = await resolvePermissionChecker({ userId, projectId, log })
    const definitions = inAppChatTools({ ...server, projectId }, userId, log)
        .filter((definition) => CHAT_TOOL_NAMES.includes(definition.title) && !(server.disabledTools ?? []).includes(definition.title))
    return Object.fromEntries(definitions.map((definition) => [definition.title, tool({
        description: definition.description,
        inputSchema: z.object(definition.inputSchema),
        execute: async (input: Record<string, unknown>) => {
            const execute = checker.wrapExecute({ execute: definition.execute, permission: definition.permission, toolTitle: definition.title })
            const { data, error } = await tryCatch(() => execute(input))
            const ok = isNil(error) && !isNil(data) && data.isError !== true
            record({ tool: definition.title, ok })
            return isNil(data) ? { error: 'tool_failed' } : textOf(data)
        },
    })]))
}

function agentTools({ projectId, log, record }: ToolParams): ToolSet {
    return {
        vb_list_agents: tool({
            description: 'List the saved agents in this project. Each agent is set up for one job and has its own tools.',
            inputSchema: z.object({}),
            execute: async () => {
                const agents = await vbAgentService(log).list({ projectId })
                record({ tool: 'vb_list_agents', ok: true })
                return agents.map((agent) => ({ id: agent.id, name: agent.name, description: agent.description, apps: agent.pieces }))
            },
        }),
        vb_run_agent: tool({
            description: 'Hand a task to one of the saved agents and wait for its result. Use vb_list_agents first to find the agent id.',
            inputSchema: z.object({ agentId: z.string(), task: z.string().min(1) }),
            execute: async ({ agentId, task }: { agentId: string, task: string }) => {
                const { data, error } = await tryCatch(() => runAgentAndWait({ agentId, task, projectId, log }))
                const ok = isNil(error) && data?.status === 'succeeded'
                record({ tool: 'vb_run_agent', ok })
                return isNil(data) ? { error: 'agent_failed' } : data
            },
        }),
    }
}

async function runAgentAndWait({ agentId, task, projectId, log }: { agentId: string, task: string, projectId: string, log: FastifyBaseLogger }): Promise<{ status: string, output: unknown, error: string | null }> {
    const service = vbAgentService(log)
    const started = await service.startRun({ agentId, projectId, prompt: task, source: 'chat' })
    for (let attempt = 0; attempt < AGENT_POLL_ATTEMPTS; attempt++) {
        const run = await service.getRunOrThrow({ id: started.id, projectId })
        if (run.status !== 'running') {
            return { status: run.status, output: run.output, error: run.error }
        }
        await new Promise((resolve) => setTimeout(resolve, AGENT_POLL_MS))
    }
    return { status: 'running', output: null, error: 'still_running' }
}

async function outsideTools({ projectId, log, record }: ToolParams): Promise<{ tools: ToolSet, close: () => Promise<void> }> {
    const servers = await mcpServerRepo().findBy({ projectId })
    const clients = await Promise.all(servers.map(async (server) => {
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
            log.warn({ error, project: { id: projectId } }, '[vbChatTools#outsideTools] Could not reach an MCP server')
            return null
        }
        return { server, client }
    }))
    const connected = clients.filter((entry): entry is { server: typeof servers[number], client: MCPClient } => !isNil(entry))
    const toolLists = await Promise.all(connected.map(async ({ server, client }) => {
        const { data: tools } = await tryCatch(() => client.tools())
        const prefix = slug(server.name)
        return Object.entries(tools ?? {}).map(([name, found]): [string, Tool] => [`${prefix}__${name}`.slice(0, MAX_TOOL_NAME), tool({
            description: found.description ?? name,
            inputSchema: found.inputSchema,
            execute: async (input: unknown, options) => {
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

type ToolParams = {
    projectId: string
    log: FastifyBaseLogger
    record: (call: ChatToolCall) => void
}

type ForTurnParams = {
    projectId: string
    userId: string
    log: FastifyBaseLogger
}

type ChatToolBox = {
    tools: ToolSet
    calls: () => ChatToolCall[]
    close: () => Promise<void>
}
