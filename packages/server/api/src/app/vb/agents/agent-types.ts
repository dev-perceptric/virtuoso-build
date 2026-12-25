import { z } from 'zod'

export const AGENT_MAX_STEPS_LIMIT = 25
export const AGENT_DEFAULT_MAX_STEPS = 15
export const AGENT_MAX_OUTPUT_FIELDS = 12
export const AGENT_MAX_TOOLS = 20

export const AgentTier = z.enum(['fast', 'smart'])
export type AgentTier = z.infer<typeof AgentTier>

export const AgentToolRule = z.enum(['auto', 'ask', 'off'])
export type AgentToolRule = z.infer<typeof AgentToolRule>

export const AgentTool = z.object({
    pieceName: z.string().min(1),
    pieceVersion: z.string().min(1),
    actionName: z.string().min(1),
    fixed: z.record(z.string(), z.unknown()).default({}),
    rule: AgentToolRule.optional(),
})
export type AgentTool = z.infer<typeof AgentTool>

export const AgentOutputField = z.object({
    name: z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/),
    description: z.string().default(''),
    type: z.enum(['text', 'number', 'boolean']).default('text'),
})
export type AgentOutputField = z.infer<typeof AgentOutputField>

export const AgentRunStatus = z.enum(['running', 'waiting', 'succeeded', 'failed'])
export type AgentRunStatus = z.infer<typeof AgentRunStatus>

export const AgentRunSource = z.enum(['chat', 'flow'])
export type AgentRunSource = z.infer<typeof AgentRunSource>

export const TranscriptEntry = z.discriminatedUnion('type', [
    z.object({ type: z.literal('user'), text: z.string() }),
    z.object({ type: z.literal('text'), text: z.string() }),
    z.object({ type: z.literal('tool_call'), tool: z.string(), input: z.unknown(), output: z.unknown(), ok: z.boolean() }),
    z.object({ type: z.literal('approval'), tool: z.string(), approvalId: z.string() }),
])
export type TranscriptEntry = z.infer<typeof TranscriptEntry>

export const AgentInput = z.object({
    name: z.string().min(1).max(100),
    description: z.string().max(500).default(''),
    instructions: z.string().max(20000).default(''),
    tier: AgentTier.default('fast'),
    tools: z.array(AgentTool).max(AGENT_MAX_TOOLS).default([]),
    outputFields: z.array(AgentOutputField).max(AGENT_MAX_OUTPUT_FIELDS).default([]),
    maxSteps: z.number().int().min(1).max(AGENT_MAX_STEPS_LIMIT).default(AGENT_DEFAULT_MAX_STEPS),
    searchesLibrary: z.boolean().default(false),
})
export type AgentInput = z.infer<typeof AgentInput>

export const VbAgent = AgentInput.extend({
    id: z.string(),
    created: z.string(),
    updated: z.string(),
    projectId: z.string(),
    avatarSeed: z.string(),
})
export type VbAgent = z.infer<typeof VbAgent>

export const VbAgentRun = z.object({
    id: z.string(),
    created: z.string(),
    updated: z.string(),
    agentId: z.string(),
    projectId: z.string(),
    source: AgentRunSource,
    flowRunId: z.string().nullable(),
    waitpointId: z.string().nullable(),
    prompt: z.string(),
    status: AgentRunStatus,
    transcript: z.array(TranscriptEntry),
    output: z.unknown().nullable(),
    error: z.string().nullable(),
    toolCalls: z.number(),
    finished: z.string().nullable(),
    startedByUserId: z.string().nullable(),
})
export type VbAgentRun = z.infer<typeof VbAgentRun>

export const AgentSummary = VbAgent.extend({
    lastRun: z.object({ status: AgentRunStatus, created: z.string() }).nullable(),
    pieces: z.array(z.string()),
})
export type AgentSummary = z.infer<typeof AgentSummary>

export const ToolSpec = z.object({
    name: z.string(),
    description: z.string(),
    inputSchema: z.record(z.string(), z.unknown()),
})
export type ToolSpec = z.infer<typeof ToolSpec>

export const AgentServiceResult = z.object({
    status: z.enum(['succeeded', 'failed']),
    transcript: z.array(TranscriptEntry),
    output: z.unknown().nullable(),
    error: z.string().nullable().optional(),
    usage: z.object({ credits: z.number(), steps: z.number() }).optional(),
})
export type AgentServiceResult = z.infer<typeof AgentServiceResult>

export const ToolCallRequest = z.object({
    runId: z.string(),
    tool: z.string(),
    input: z.record(z.string(), z.unknown()),
})
export type ToolCallRequest = z.infer<typeof ToolCallRequest>

export type ToolCallResult = {
    ok: boolean
    output: unknown
    waitingFor?: string
}
