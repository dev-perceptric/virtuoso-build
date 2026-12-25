import { isNil, tryCatch } from '@activepieces/core-utils'
import { generateText, LanguageModel, Output } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { PLAN_READ_ONLY, READ_ONLY_TEXT, vbPlanRules } from '../billing/plans/plan-rules'
import { AI_LIMIT_REACHED, AiLimitReachedError } from './ai-limits'
import { vbLocalModel } from './local-model'

export const vbLocalAi = {
    async run({ task, body, platformId, projectId, log }: RunParams): Promise<{ status: number, data: unknown }> {
        const parsed = AiInput.safeParse(body)
        if (!parsed.success) {
            return { status: StatusCodes.BAD_REQUEST, data: { code: 'vb_bad_ai_input' } }
        }
        const input = parsed.data
        const { data: model, error: modelError } = await tryCatch(() => vbLocalModel.forProject({ platformId, projectId, tier: input.tier ?? 'fast', source: 'flow', log }))
        if (vbPlanRules.isReadOnlyError(modelError)) {
            return { status: StatusCodes.PAYMENT_REQUIRED, data: { code: PLAN_READ_ONLY, message: READ_ONLY_TEXT } }
        }
        if (!isNil(modelError) || isNil(model)) {
            return { status: StatusCodes.SERVICE_UNAVAILABLE, data: { code: 'no_ai_provider' } }
        }
        const { data, error } = await tryCatch(() => runTask({ task, input, model }))
        if (error instanceof AiLimitReachedError) {
            return { status: StatusCodes.PAYMENT_REQUIRED, data: { code: AI_LIMIT_REACHED, message: LIMIT_MESSAGE } }
        }
        if (!isNil(error) || isNil(data)) {
            log.warn({ error, project: { id: projectId } }, '[vbLocalAi#run] Model call failed')
            return { status: StatusCodes.BAD_GATEWAY, data: { code: 'model_failed' } }
        }
        return { status: StatusCodes.OK, data: { ...data, creditsUsed: 0 } }
    },
}

async function runTask({ task, input, model }: { task: AiTask, input: AiInput, model: LanguageModel }): Promise<Record<string, unknown>> {
    switch (task) {
        case 'generate': {
            const response = await generateText({ model, system: input.instructions, prompt: input.prompt ?? '' })
            return { text: response.text }
        }
        case 'extract': {
            const fields = input.fields ?? []
            const shape = Object.fromEntries(fields.map((field) => [field.name, z.string().nullable().describe(field.description ?? field.name)]))
            const response = await generateText({
                model,
                system: 'Pull the listed fields out of the text. Use null when a field is not in the text.',
                prompt: input.text ?? '',
                output: Output.object({ schema: z.object(shape) }),
            })
            return { fields: response.output }
        }
        case 'classify': {
            const categories = input.categories ?? []
            const [first, ...rest] = categories
            if (isNil(first)) {
                throw new Error('no_categories')
            }
            const response = await generateText({
                model,
                system: 'Pick the one category that fits the text best.',
                prompt: input.text ?? '',
                output: Output.choice({ options: [first, ...rest] }),
            })
            return { category: response.output }
        }
    }
}

const AiInput = z.object({
    prompt: z.string().optional(),
    instructions: z.string().optional(),
    text: z.string().optional(),
    fields: z.array(z.object({ name: z.string().min(1), description: z.string().optional() })).optional(),
    categories: z.array(z.string().min(1)).optional(),
    tier: z.string().optional(),
})

const LIMIT_MESSAGE = 'This company has used its AI limit for this month.'

export const VB_LOCAL_AI_TASKS = ['generate', 'extract', 'classify'] as const

type AiTask = typeof VB_LOCAL_AI_TASKS[number]
type AiInput = z.infer<typeof AiInput>

type RunParams = {
    task: AiTask
    body: unknown
    platformId: string
    projectId: string
    log: FastifyBaseLogger
}
