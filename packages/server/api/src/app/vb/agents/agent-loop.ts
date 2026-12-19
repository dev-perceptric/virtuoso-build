import { isNil, tryCatch } from '@activepieces/core-utils'
import { generateText, hasToolCall, LanguageModel, stepCountIs, tool, ToolSet } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { vbLocalModel } from '../ai/local-model'
import { FINISH_TOOL_NAME } from './agent-tools'
import { AgentServiceResult, ToolSpec, TranscriptEntry, VbAgent } from './agent-types'

export const vbAgentLoop = {
    async run({ agent, prompt, tools, platformId, log, callTool }: RunParams): Promise<AgentServiceResult> {
        const { data: model, error: modelError } = await tryCatch(() => modelFor({ agent, platformId, log }))
        if (!isNil(modelError) || isNil(model)) {
            log.warn({ error: modelError, platform: { id: platformId } }, '[vbAgentLoop#run] No AI model for this platform')
            return failed('no_ai_provider')
        }
        const steps: TranscriptEntry[] = []
        const finished: { output: Record<string, unknown> | null } = { output: null }
        const toolSet: ToolSet = Object.fromEntries(tools.map((spec) => [spec.name, tool({
            description: spec.description,
            inputSchema: z.fromJSONSchema(spec.inputSchema),
            execute: async (input: unknown) => {
                const args = isRecord(input) ? input : {}
                if (spec.name === FINISH_TOOL_NAME) {
                    finished.output = args
                    return { ok: true }
                }
                const result = await callTool({ tool: spec.name, input: args })
                steps.push({ type: 'tool_call', tool: spec.name, input: args, output: result.output, ok: result.ok })
                return result.output
            },
        })]))
        const { data: response, error } = await tryCatch(() => generateText({
            model,
            system: systemPrompt(agent),
            prompt,
            tools: toolSet,
            stopWhen: [hasToolCall(FINISH_TOOL_NAME), stepCountIs(agent.maxSteps + 1)],
        }))
        if (!isNil(error) || isNil(response)) {
            log.warn({ error, agent: { id: agent.id } }, '[vbAgentLoop#run] Model call failed')
            return { status: 'failed', transcript: steps, output: null, error: 'model_failed' }
        }
        const text = response.text.trim()
        const transcript: TranscriptEntry[] = text.length > 0 ? [...steps, { type: 'text', text }] : steps
        if (!isNil(finished.output)) {
            return { status: 'succeeded', transcript, output: finished.output, error: null }
        }
        if (text.length > 0 && agent.outputFields.length === 0) {
            return { status: 'succeeded', transcript, output: { answer: text }, error: null }
        }
        return { status: 'failed', transcript, output: null, error: 'no_result' }
    },
}

async function modelFor({ agent, platformId, log }: { agent: VbAgent, platformId: string, log: FastifyBaseLogger }): Promise<LanguageModel> {
    return vbLocalModel.forProject({ platformId, projectId: agent.projectId, tier: agent.tier, log })
}

function systemPrompt(agent: VbAgent): string {
    const parts = [
        `You are ${agent.name}, an agent that works inside VirtuosoBuild.`,
        agent.description,
        agent.instructions,
        `Use the tools to do the task. When you are done, call the ${FINISH_TOOL_NAME} tool once with the result. Never make up data a tool did not return.`,
    ]
    return parts.filter((part) => part.trim().length > 0).join('\n\n')
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function failed(code: string): AgentServiceResult {
    return { status: 'failed', transcript: [], output: null, error: code }
}

type RunParams = {
    agent: VbAgent
    prompt: string
    tools: ToolSpec[]
    platformId: string
    log: FastifyBaseLogger
    callTool: (params: { tool: string, input: Record<string, unknown> }) => Promise<{ ok: boolean, output: unknown }>
}
