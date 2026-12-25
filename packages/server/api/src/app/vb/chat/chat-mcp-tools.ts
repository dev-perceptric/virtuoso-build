import { isNil, Permission, tryCatch } from '@activepieces/core-utils'
import { McpToolDefinition, McpToolResult, ProjectScopedMcpServer } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { vbAgentService } from '../agents/agent.service'
import { vbChatService } from './chat.service'

export const vbChatMcpTools = (mcp: ProjectScopedMcpServer, userId: string | undefined, log: FastifyBaseLogger): McpToolDefinition[] => [
    {
        title: 'vb_ask',
        description: 'Ask the VirtuosoBuild assistant a question or give it a task. It looks things up and acts in the apps this company has connected, and can hand work to saved agents.',
        inputSchema: { question: z.string().min(1).max(QUESTION_MAX_LENGTH) },
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
        permission: Permission.WRITE_FLOW,
        execute: async (args) => {
            const question = typeof args.question === 'string' ? args.question : ''
            if (isNil(userId) || question.length === 0) {
                return errorResult('vb_ask needs a signed-in user and a question.')
            }
            const { data, error } = await tryCatch(() => vbChatService(log).ask({ projectId: mcp.projectId, userId, question }))
            if (!isNil(error) || isNil(data)) {
                return errorResult('The assistant could not answer. Please try again.')
            }
            const used = data.toolCalls.length === 0 ? '' : `\n\nTools used: ${data.toolCalls.map((call) => call.tool).join(', ')}`
            const waiting = data.approvals.length === 0 ? '' : `\n\n${data.approvals.length} action(s) are waiting in Approvals in the VirtuosoBuild app. They run only after the user approves them there.`
            return { content: [{ type: 'text', text: `${data.text}${used}${waiting}` }] }
        },
    },
    {
        title: 'vb_list_agents',
        description: 'List the saved VirtuosoBuild agents in this project. Each agent is set up for one job.',
        inputSchema: {},
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        permission: Permission.READ_AGENT,
        execute: async () => {
            const agents = await vbAgentService(log).list({ projectId: mcp.projectId })
            const rows = agents.map((agent) => ({ id: agent.id, name: agent.name, description: agent.description, apps: agent.pieces }))
            return { content: [{ type: 'text', text: JSON.stringify(rows) }] }
        },
    },
    {
        title: 'vb_start_agent_run',
        description: 'Start a saved VirtuosoBuild agent on a task. Returns a run id. Use vb_get_agent_run to check the result.',
        inputSchema: { agentId: z.string(), task: z.string().min(1).max(QUESTION_MAX_LENGTH) },
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
        permission: Permission.WRITE_AGENT,
        execute: async (args) => {
            const agentId = typeof args.agentId === 'string' ? args.agentId : ''
            const task = typeof args.task === 'string' ? args.task : ''
            const { data, error } = await tryCatch(() => vbAgentService(log).startRun({ agentId, projectId: mcp.projectId, prompt: task, source: 'chat', userId: userId ?? null }))
            if (!isNil(error) || isNil(data)) {
                return errorResult('Could not start that agent. Check the agent id with vb_list_agents.')
            }
            return { content: [{ type: 'text', text: JSON.stringify({ runId: data.id, status: data.status }) }] }
        },
    },
    {
        title: 'vb_get_agent_run',
        description: 'Get the status and result of a VirtuosoBuild agent run.',
        inputSchema: { runId: z.string() },
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        permission: Permission.READ_AGENT,
        execute: async (args) => {
            const runId = typeof args.runId === 'string' ? args.runId : ''
            const { data, error } = await tryCatch(() => vbAgentService(log).getRunForUserOrThrow({ id: runId, projectId: mcp.projectId, userId: userId ?? '' }))
            if (!isNil(error) || isNil(data)) {
                return errorResult('No agent run with that id in this project.')
            }
            return { content: [{ type: 'text', text: JSON.stringify({ status: data.status, output: data.output, error: data.error }) }] }
        },
    },
]

function errorResult(text: string): McpToolResult {
    return { content: [{ type: 'text', text }], isError: true }
}

const QUESTION_MAX_LENGTH = 20000
