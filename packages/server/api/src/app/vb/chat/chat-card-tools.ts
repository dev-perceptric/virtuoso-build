import { isNil, tryCatch } from '@activepieces/core-utils'
import { McpToolResult } from '@activepieces/shared'
import { tool, ToolSet } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { flowService } from '../../flows/flow/flow.service'
import { mcpUtils } from '../../mcp/tools/mcp-utils'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { ChatCard, ChatCardOption, ChatCardQuestion, ChatToolCall } from './chat-types'

export const vbChatCardTools = {
    forTurn({ projectId, platformId, log, record }: CardToolParams): CardBox {
        const cards: ChatCard[] = []
        const show = (card: ChatCard): void => {
            const known = cards.findIndex((shown) => keyOf(shown) === keyOf(card))
            cards.splice(known < 0 ? cards.length : known, known < 0 ? 0 : 1, card)
        }
        const showAutomation = async (flowId: string): Promise<boolean> => {
            const { data: flow } = await tryCatch(() => flowService(log).getOnePopulated({ id: flowId, projectId }))
            if (isNil(flow)) {
                return false
            }
            show({ type: 'automation', flowId, name: flow.version.displayName })
            return true
        }
        const tools: ToolSet = {
            [CONNECT_TOOL]: tool({
                description: 'Show a card in the chat where the person signs in to an app or picks one of its connections. Call it once for each app that ap_list_connections does not show as connected.',
                inputSchema: z.object({
                    pieceName: z.string().describe('The app, e.g. "@activepieces/piece-slack"'),
                    why: z.string().max(200).describe('One short plain sentence: what the login is for'),
                }),
                execute: async ({ pieceName, why }: { pieceName: string, why: string }) => {
                    const { data: found } = await tryCatch(() => mcpUtils.resolveLatestPieceVersion({ pieceName, projectId, platformId, log }))
                    const name = isNil(found) || !isNil(found.error) ? undefined : found.normalizedPieceName
                    const piece = isNil(name) ? undefined : await pieceMetadataService(log).get({ name, projectId, platformId })
                    const ok = !isNil(piece) && !isNil(piece.auth)
                    record({ tool: CONNECT_TOOL, ok })
                    if (isNil(piece)) {
                        return { error: 'There is no app with this name. Find the right one with ap_research_pieces.' }
                    }
                    if (isNil(piece.auth)) {
                        return { result: `${piece.displayName} needs no login. Carry on without a card.` }
                    }
                    show({ type: 'connect', pieceName: piece.name, appName: piece.displayName, why })
                    return SHOWN
                },
            }),
            [QUESTIONS_TOOL]: tool({
                description: 'Show a card in the chat with one to four questions the person answers by picking or typing. Put everything you still need in one call.',
                inputSchema: z.object({ questions: z.array(QuestionInput).min(1).max(MAX_QUESTIONS) }),
                execute: async ({ questions }: { questions: QuestionInput[] }) => {
                    const ready = await Promise.all(questions.map((question) => withOptions({ question, projectId, platformId, log })))
                    show({ type: 'questions', questions: ready })
                    record({ tool: QUESTIONS_TOOL, ok: true })
                    return SHOWN
                },
            }),
            [AUTOMATION_TOOL]: tool({
                description: 'Show the card of an automation that already exists, with its steps and the buttons to connect apps, test it and turn it on. New and changed automations show their card by themselves.',
                inputSchema: z.object({ flowId: z.string() }),
                execute: async ({ flowId }: { flowId: string }) => {
                    const ok = await showAutomation(flowId)
                    record({ tool: AUTOMATION_TOOL, ok })
                    return ok ? SHOWN : { error: 'There is no automation with this id. Use ap_list_flows.' }
                },
            }),
        }
        return {
            tools,
            cards: () => [...cards],
            afterTool: async ({ name, input, result }) => {
                const flowId = BUILDING_TOOLS.includes(name) ? flowIdOf({ input, result }) : undefined
                if (!isNil(flowId)) {
                    await showAutomation(flowId)
                }
            },
        }
    },
    note: [
        'The person builds automations by talking to you, and everything they need must come to them in this chat. Never send them to another page to set something up, and never ask for a password, key or token in the chat.',
        'When an app is needed that ap_list_connections does not show as connected, call vb_ask_to_connect for it. When you need a choice or a detail that only the person knows, call vb_ask_questions: ask for everything at once, offer the likely answers as options, and use optionsFrom for lists that live in an app, such as channels, sheets or folders. Do not write those questions as text, do not ask about what you can look up, and pick sensible defaults for small things.',
        'You can show both cards in one turn. After you show one, end your turn with one short sentence. Their answer arrives as their next message.',
        'As soon as you know enough, build the automation with ap_build_flow, or change one with ap_update_step, ap_update_trigger, ap_add_step and ap_delete_step. A card with its steps and the buttons to test it and turn it on appears by itself, so do not list the steps, links or ids. Say in one or two short sentences what it does and what is still missing.',
        'If a test failed, look at the run with ap_get_run, repair the automation, and say what you changed.',
    ].join('\n\n'),
    buildingTools: ['ap_create_table', 'ap_update_trigger', 'ap_update_step', 'ap_add_step', 'ap_delete_step'],
}

async function withOptions({ question, projectId, platformId, log }: { question: QuestionInput, projectId: string, platformId: string, log: FastifyBaseLogger }): Promise<ChatCardQuestion> {
    const { optionsFrom } = question
    const found = isNil(optionsFrom) ? [] : await optionsOf({ source: optionsFrom, projectId, platformId, log })
    const options = [...found, ...question.options ?? []].filter((option, index, all) => all.findIndex(({ label }) => label === option.label) === index).slice(0, MAX_OPTIONS)
    return { question: question.question, options, many: question.many ?? false, allowOther: options.length === 0 || (question.allowOther ?? true) }
}

async function optionsOf({ source, projectId, platformId, log }: { source: OptionsSource, projectId: string, platformId: string, log: FastifyBaseLogger }): Promise<ChatCardOption[]> {
    const { data, error } = await tryCatch(async () => {
        const piece = await mcpUtils.resolveLatestPieceVersion({ pieceName: source.pieceName, projectId, platformId, log })
        if (piece.error) {
            return null
        }
        return mcpUtils.executePropertyResolution({
            pieceName: piece.normalizedPieceName,
            pieceVersion: piece.pieceVersion,
            actionOrTriggerName: source.actionOrTriggerName,
            propertyName: source.propertyName,
            auth: source.connectionExternalId,
            input: source.input,
            projectId,
            platformId,
            log,
        })
    })
    if (!isNil(error)) {
        log.warn({ error, project: { id: projectId } }, '[vbChatCardTools#optionsOf] Could not load the options of a question')
    }
    return data?.status === 'options' ? data.options.filter(({ label }) => label.length > 0).map(({ label }) => ({ label })) : []
}

function flowIdOf({ input, result }: { input: Record<string, unknown>, result: McpToolResult }): string | undefined {
    const made = result.structuredContent?.['flowId']
    if (typeof made === 'string') {
        return made
    }
    const failed = result.isError === true || result.content.some(({ text }) => text.startsWith('❌'))
    const given = input['flowId']
    return !failed && typeof given === 'string' ? given : undefined
}

function keyOf(card: ChatCard): string {
    switch (card.type) {
        case 'connect':
            return `connect:${card.pieceName}`
        case 'questions':
            return 'questions'
        case 'automation':
            return `automation:${card.flowId}`
    }
}

const CONNECT_TOOL = 'vb_ask_to_connect'
const QUESTIONS_TOOL = 'vb_ask_questions'
const AUTOMATION_TOOL = 'vb_show_automation'
const BUILDING_TOOLS = ['ap_build_flow', 'ap_update_trigger', 'ap_update_step', 'ap_add_step', 'ap_delete_step']
const MAX_QUESTIONS = 4
const MAX_OPTIONS = 200
const SHOWN = { status: 'shown', message: 'The person sees the card now. End your turn with one short sentence.' }

const OptionsSource = z.object({
    pieceName: z.string(),
    actionOrTriggerName: z.string(),
    propertyName: z.string(),
    connectionExternalId: z.string().optional(),
    input: z.record(z.string(), z.unknown()).optional(),
})
type OptionsSource = z.infer<typeof OptionsSource>

const QuestionInput = z.object({
    question: z.string().min(1).max(200),
    options: z.array(z.object({ label: z.string().min(1).max(200), detail: z.string().max(200).optional() })).max(12).optional(),
    optionsFrom: OptionsSource.optional().describe('Load the options from a dropdown of a connected app, e.g. the channel field of a Slack action'),
    many: z.boolean().optional().describe('True when the person may pick more than one'),
    allowOther: z.boolean().optional().describe('False when only the listed options are possible'),
})
type QuestionInput = z.infer<typeof QuestionInput>

type CardToolParams = {
    projectId: string
    platformId: string
    log: FastifyBaseLogger
    record: (call: ChatToolCall) => void
}

type CardBox = {
    tools: ToolSet
    cards: () => ChatCard[]
    afterTool: (call: { name: string, input: Record<string, unknown>, result: McpToolResult }) => Promise<void>
}
