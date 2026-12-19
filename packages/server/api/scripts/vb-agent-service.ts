import { createHmac, timingSafeEqual } from 'crypto'
import { IncomingMessage, ServerResponse } from 'http'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'

export function createVbAgentService({ token, planAiTiers, spend, refund, postToolCall = postWithFetch }: CreateVbAgentServiceParams): VbAgentService {
    const runs: AgentRunRecord[] = []

    async function callTool({ request, tool, input }: { request: AgentRunRequest, tool: string, input: Record<string, unknown> }): Promise<ToolReply> {
        const body = JSON.stringify({ runId: request.runId, tool, input })
        const timestamp = Math.floor(Date.now() / MS_PER_SECOND)
        const signature = createHmac('sha256', token).update(`${timestamp}.${body}`).digest('hex')
        const reply = await postToolCall({ url: request.callbackUrl, body, headers: { 'content-type': 'application/json', 'x-vb-timestamp': String(timestamp), 'x-vb-signature': signature } })
        const parsed = ToolReply.safeParse(reply.body)
        return reply.status === StatusCodes.OK && parsed.success ? parsed.data : { ok: false, output: { error: `callback_${reply.status}` } }
    }

    async function run(request: AgentRunRequest): Promise<{ status: number, body: unknown }> {
        const cost = TIER_COST[request.agent.tier]
        if (!planAiTiers(request.workspaceId).includes(request.agent.tier)) {
            return { status: StatusCodes.PAYMENT_REQUIRED, body: { code: 'ai_tier_locked' } }
        }
        if (!spend({ workspaceId: request.workspaceId, action: `agent.run.${request.agent.tier}`, amount: cost })) {
            return { status: StatusCodes.PAYMENT_REQUIRED, body: { code: 'insufficient_credits' } }
        }
        const result = await loop(request)
        if (result.status === 'failed' && result.transcript.length === 0) {
            refund({ workspaceId: request.workspaceId, action: `agent.run.${request.agent.tier}`, amount: cost })
        }
        runs.push({ request, result })
        return { status: StatusCodes.OK, body: { ...result, usage: { credits: result.transcript.length === 0 && result.status === 'failed' ? 0 : cost, steps: result.steps } } }
    }

    async function loop(request: AgentRunRequest): Promise<LoopResult> {
        const script = scriptOf(request.prompt)
        if (script.modelError) {
            return { status: 'failed', transcript: [], output: null, error: 'ai_model_error', steps: 0 }
        }
        const calls = script.repeatFirstTool ? Array.from({ length: request.agent.maxSteps + 1 }, () => script.calls[0]).filter((call) => call !== undefined) : script.calls
        const steps = await calls.reduce<Promise<TranscriptStep[]>>(async (previous, call) => {
            const done = await previous
            if (done.length >= request.agent.maxSteps) {
                return done
            }
            const reply = await callTool({ request, tool: call.tool, input: call.input })
            return [...done, { type: 'tool_call', tool: call.tool, input: call.input, output: reply.output, ok: reply.ok }]
        }, Promise.resolve([]))
        if (calls.length > request.agent.maxSteps) {
            return { status: 'failed', transcript: steps, output: null, error: 'max_steps_reached', steps: steps.length }
        }
        const output = finishOutput({ request, values: script.values })
        return { status: 'succeeded', transcript: [...steps, { type: 'text', text: 'Done.' }], output, error: null, steps: steps.length }
    }

    async function handle({ req, res }: { req: IncomingMessage, res: ServerResponse }): Promise<boolean> {
        const url = new URL(req.url ?? '/', 'http://localhost')
        if (url.pathname !== RUNS_PATH) {
            return false
        }
        if (!hasToken({ header: req.headers.authorization, token })) {
            send({ res, status: StatusCodes.UNAUTHORIZED, body: { code: 'unauthorized' } })
            return true
        }
        const parsed = AgentRunRequest.safeParse(JSON.parse(await readBody(req) || '{}'))
        if (req.method !== 'POST' || !parsed.success) {
            send({ res, status: StatusCodes.BAD_REQUEST, body: { code: 'invalid_request' } })
            return true
        }
        const reply = await run(parsed.data)
        send({ res, status: reply.status, body: reply.body })
        return true
    }

    return {
        handle,
        run,
        runs: () => [...runs],
    }
}

function scriptOf(prompt: string): Script {
    const lines = prompt.split('\n').map((line) => line.trim())
    const calls = lines.filter((line) => line.startsWith('tool ')).map((line) => {
        const [, tool, ...rest] = line.split(' ')
        const parsed: unknown = JSON.parse(rest.join(' ') || '{}')
        return { tool, input: typeof parsed === 'object' && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {} }
    })
    const values = Object.fromEntries(lines.filter((line) => line.startsWith('set ')).map((line) => {
        const [key, ...rest] = line.slice('set '.length).split('=')
        return [key.trim(), rest.join('=').trim()]
    }))
    return { calls, values, modelError: lines.includes('[fail]'), repeatFirstTool: lines.includes('[loop]') }
}

function finishOutput({ request, values }: { request: AgentRunRequest, values: Record<string, string> }): Record<string, unknown> {
    if (request.agent.outputFields.length === 0) {
        return { answer: values['answer'] ?? `Done: ${request.prompt.split('\n')[0]}` }
    }
    return Object.fromEntries(request.agent.outputFields.map((field) => [field.name, values[field.name] ?? null]))
}

async function postWithFetch({ url, body, headers }: PostToolCallParams): Promise<{ status: number, body: unknown }> {
    const response = await fetch(url, { method: 'POST', body, headers })
    return { status: response.status, body: await response.json() }
}

function hasToken({ header, token }: { header: string | undefined, token: string }): boolean {
    const expected = Buffer.from(`Bearer ${token}`)
    const given = Buffer.from(header ?? '')
    return given.length === expected.length && timingSafeEqual(given, expected)
}

function send({ res, status, body }: { res: ServerResponse, status: number, body: unknown }): void {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<string> {
    const chunks: unknown[] = await req.toArray()
    return Buffer.concat(chunks.map((chunk) => Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))).toString('utf8')
}

const RUNS_PATH = '/automations/runs'
const MS_PER_SECOND = 1000
const TIER_COST: Record<'fast' | 'smart', number> = { fast: 1, smart: 3 }

const AgentRunRequest = z.object({
    runId: z.string(),
    workspaceId: z.string(),
    agent: z.object({
        id: z.string(),
        name: z.string(),
        instructions: z.string(),
        tier: z.enum(['fast', 'smart']),
        maxSteps: z.number(),
        outputFields: z.array(z.object({ name: z.string() })),
    }),
    prompt: z.string(),
    tools: z.array(z.object({ name: z.string(), description: z.string(), inputSchema: z.record(z.string(), z.unknown()) })),
    callbackUrl: z.string(),
})
type AgentRunRequest = z.infer<typeof AgentRunRequest>

const ToolReply = z.object({ ok: z.boolean(), output: z.unknown() })
type ToolReply = z.infer<typeof ToolReply>

type TranscriptStep =
    | { type: 'tool_call', tool: string, input: Record<string, unknown>, output: unknown, ok: boolean }
    | { type: 'text', text: string }

type LoopResult = {
    status: 'succeeded' | 'failed'
    transcript: TranscriptStep[]
    output: Record<string, unknown> | null
    error: string | null
    steps: number
}

type Script = {
    calls: { tool: string, input: Record<string, unknown> }[]
    values: Record<string, string>
    modelError: boolean
    repeatFirstTool: boolean
}

type AgentRunRecord = { request: AgentRunRequest, result: LoopResult }

type PostToolCallParams = { url: string, body: string, headers: Record<string, string> }

type CreditChange = { workspaceId: string, action: string, amount: number }

type CreateVbAgentServiceParams = {
    token: string
    planAiTiers: (workspaceId: string) => string[]
    spend: (params: CreditChange) => boolean
    refund: (params: CreditChange) => void
    postToolCall?: (params: PostToolCallParams) => Promise<{ status: number, body: unknown }>
}

export type VbAgentService = {
    handle(params: { req: IncomingMessage, res: ServerResponse }): Promise<boolean>
    run(request: AgentRunRequest): Promise<{ status: number, body: unknown }>
    runs(): AgentRunRecord[]
}
