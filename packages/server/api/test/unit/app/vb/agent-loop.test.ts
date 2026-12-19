import { LanguageModelV4GenerateResult } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import Fastify from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { vbAgentLoop } from '../../../../src/app/vb/agents/agent-loop'
import { agentTools } from '../../../../src/app/vb/agents/agent-tools'
import { ToolSpec, VbAgent } from '../../../../src/app/vb/agents/agent-types'
import { vbLocalAi } from '../../../../src/app/vb/ai/local-ai'
import { vbLocalModel } from '../../../../src/app/vb/ai/local-model'

const log = Fastify({ logger: false }).log

afterEach(() => {
    vi.restoreAllMocks()
})

describe('vbAgentLoop', () => {
    it('calls a tool, then finishes with the output', async () => {
        useModel([
            toolCall({ name: 'crm__find', input: { query: 'acme' } }),
            toolCall({ name: 'finish', input: { answer: 'Acme' } }),
        ])
        const callTool = vi.fn().mockResolvedValue({ ok: true, output: { rows: [{ name: 'Acme' }] } })
        const result = await vbAgentLoop.run({ agent: agent({}), prompt: 'find acme', tools: tools(), platformId: 'p1', log, callTool })
        expect(callTool).toHaveBeenCalledWith({ tool: 'crm__find', input: { query: 'acme' } })
        expect(result.status).toBe('succeeded')
        expect(result.output).toEqual({ answer: 'Acme' })
        expect(result.transcript[0]).toMatchObject({ type: 'tool_call', tool: 'crm__find', ok: true })
    })

    it('a plain text answer succeeds when the agent has no output fields', async () => {
        useModel([text('All done.')])
        const result = await vbAgentLoop.run({ agent: agent({}), prompt: 'hi', tools: tools(), platformId: 'p1', log, callTool: vi.fn() })
        expect(result).toMatchObject({ status: 'succeeded', output: { answer: 'All done.' } })
    })

    it('fails with no_ai_provider when the platform has no model', async () => {
        vi.spyOn(vbLocalModel, 'forProject').mockRejectedValue(new Error('no_model_tier'))
        const result = await vbAgentLoop.run({ agent: agent({}), prompt: 'hi', tools: tools(), platformId: 'p1', log, callTool: vi.fn() })
        expect(result).toMatchObject({ status: 'failed', error: 'no_ai_provider' })
    })

    it('stops at maxSteps with failed', async () => {
        useModel(Array.from({ length: 5 }, () => toolCall({ name: 'crm__find', input: { query: 'x' } })))
        const callTool = vi.fn().mockResolvedValue({ ok: true, output: {} })
        const result = await vbAgentLoop.run({ agent: agent({ maxSteps: 2 }), prompt: 'loop', tools: tools(), platformId: 'p1', log, callTool })
        expect(callTool).toHaveBeenCalledTimes(3)
        expect(result).toMatchObject({ status: 'failed', error: 'no_result' })
    })
})

describe('vbLocalAi', () => {
    it('generate returns text', async () => {
        useModel([text('Hello there')])
        const result = await vbLocalAi.run({ task: 'generate', body: { prompt: 'say hi', tier: 'fast', causedByFlowId: 'f1' }, platformId: 'p1', projectId: 'pr1', log })
        expect(result).toEqual({ status: 200, data: { text: 'Hello there', creditsUsed: 0 } })
    })

    it('extract returns the listed fields', async () => {
        useModel([text(JSON.stringify({ email: 'a@b.co', phone: null }))])
        const result = await vbLocalAi.run({ task: 'extract', body: { text: 'mail a@b.co', fields: [{ name: 'email' }, { name: 'phone' }] }, platformId: 'p1', projectId: 'pr1', log })
        expect(result).toEqual({ status: 200, data: { fields: { email: 'a@b.co', phone: null }, creditsUsed: 0 } })
    })

    it('classify returns one category', async () => {
        useModel([text(JSON.stringify({ result: 'Sales' }))])
        const result = await vbLocalAi.run({ task: 'classify', body: { text: 'I want to buy', categories: ['Sales', 'Support'] }, platformId: 'p1', projectId: 'pr1', log })
        expect(result).toEqual({ status: 200, data: { category: 'Sales', creditsUsed: 0 } })
    })

    it('answers 503 when no AI provider is set up', async () => {
        vi.spyOn(vbLocalModel, 'forProject').mockRejectedValue(new Error('no_model_tier'))
        const result = await vbLocalAi.run({ task: 'generate', body: { prompt: 'x' }, platformId: 'p1', projectId: 'pr1', log })
        expect(result).toEqual({ status: 503, data: { code: 'no_ai_provider' } })
    })
})

function useModel(results: LanguageModelV4GenerateResult[]): void {
    vi.spyOn(vbLocalModel, 'forProject').mockResolvedValue(new MockLanguageModelV4({ doGenerate: results }))
}

function toolCall({ name, input }: { name: string, input: Record<string, unknown> }): LanguageModelV4GenerateResult {
    return {
        content: [{ type: 'tool-call', toolCallId: `call_${name}_${Math.random()}`, toolName: name, input: JSON.stringify(input) }],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage: USAGE,
        warnings: [],
    }
}

function text(value: string): LanguageModelV4GenerateResult {
    return { content: [{ type: 'text', text: value }], finishReason: { unified: 'stop', raw: undefined }, usage: USAGE, warnings: [] }
}

function tools(): ToolSpec[] {
    return [
        { name: 'crm__find', description: 'Find CRM rows', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
        agentTools.finishSpec([]),
    ]
}

function agent(overrides: Partial<VbAgent>): VbAgent {
    return {
        id: 'agt1', created: '', updated: '', projectId: 'pr1', avatarSeed: 's',
        name: 'Helper', description: '', instructions: '', tier: 'fast', tools: [], outputFields: [], maxSteps: 5,
        ...overrides,
    }
}

const USAGE = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
}
